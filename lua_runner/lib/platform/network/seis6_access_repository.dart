import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/config/seis6_config.dart';
import '../../domain/entities/access_state.dart';
import '../../domain/repositories/access_repository.dart';

class Seis6AccessRepository implements AccessRepository {
  static const String _kSavedLicenseKey = 'seis6_license_key';
  static const Duration _timeout = Duration(seconds: 12);
  static final RegExp _datePattern = RegExp(r'^\d{4}-\d{2}-\d{2}$');
  static final RegExp _disallowedCodeChars = RegExp(r'[/\\?#%\s]');

  static String normalizeCode(String raw) {
    return raw.trim().replaceAll(RegExp(r'\s+'), '').toUpperCase();
  }

  @override
  Future<AppConfigFetchResult> fetchAppConfig() async {
    final res = await _getJson(Seis6Config.nativeAppUri());
    if (res.networkError) {
      return const AppConfigFetchResult(
        isActive: false,
        requireKey: true,
        isMaintenance: false,
        isNetworkError: true,
        message:
            'No se pudo conectar con Seis6. Revisa tu conexión a internet e inténtalo de nuevo.',
      );
    }

    if (res.statusCode == 403 || res.statusCode == 404) {
      return const AppConfigFetchResult(
        isActive: false,
        requireKey: true,
        isMaintenance: true,
        isNetworkError: false,
        message:
            'Lua6 está en mantenimiento o desactivada temporalmente desde el panel Seis6.',
      );
    }

    if (res.statusCode != 200 || res.body == null) {
      return const AppConfigFetchResult(
        isActive: false,
        requireKey: true,
        isMaintenance: false,
        isNetworkError: true,
        message:
            'El servidor de Seis6 no respondió correctamente. Inténtalo nuevamente.',
      );
    }

    final fields = _extractFields(res.body!);
    final status = _readString(fields, 'status')?.trim().toLowerCase() ?? '';
    if (status != 'active') {
      return const AppConfigFetchResult(
        isActive: false,
        requireKey: true,
        isMaintenance: true,
        isNetworkError: false,
        message:
            'Lua6 está en mantenimiento o desactivada temporalmente desde el panel Seis6.',
      );
    }

    final requireKey = _readBool(fields, 'requireKey') ?? false;
    return AppConfigFetchResult(
      isActive: true,
      requireKey: requireKey,
      isMaintenance: false,
      isNetworkError: false,
      message: requireKey ? 'Con llave' : 'Acceso libre',
    );
  }

  @override
  Future<KeyValidationResult> validateKey(String rawCode) async {
    final code = normalizeCode(rawCode);
    if (code.isEmpty) {
      return const KeyValidationResult(
        valid: false,
        message: 'Ingresa una llave de acceso.',
      );
    }
    if (_disallowedCodeChars.hasMatch(code) || code == '.' || code == '..') {
      return const KeyValidationResult(
        valid: false,
        message: 'La llave contiene caracteres no válidos.',
      );
    }

    final res = await _getJson(Seis6Config.licenseKeyUri(code));
    if (res.networkError) {
      return const KeyValidationResult(
        valid: false,
        isNetworkError: true,
        message:
            'Error de conexión al validar la llave. Verifica tu internet e inténtalo de nuevo.',
      );
    }

    if (res.statusCode == 403 || res.statusCode == 404) {
      return const KeyValidationResult(
        valid: false,
        message: 'La llave no existe, está pausada o fue revocada.',
      );
    }

    if (res.statusCode != 200 || res.body == null) {
      return const KeyValidationResult(
        valid: false,
        isNetworkError: true,
        message:
            'No se pudo comprobar la llave en este momento. Inténtalo de nuevo.',
      );
    }

    final fields = _extractFields(res.body!);
    final status = _readString(fields, 'status')?.trim().toLowerCase() ?? '';
    if (status != 'active') {
      return const KeyValidationResult(
        valid: false,
        message: 'Esta llave está pausada, revocada o inactiva.',
      );
    }

    final appId = _readString(fields, 'appId')?.trim().toLowerCase() ?? '';
    if (appId != 'all' && appId != Seis6Config.appId) {
      return const KeyValidationResult(
        valid: false,
        message: 'Esta llave no corresponde a Lua6.',
      );
    }

    final expiresAtLabel = _readString(fields, 'expiresAtLabel')?.trim() ?? '';
    if (expiresAtLabel.toUpperCase() != 'LIFETIME') {
      if (!_datePattern.hasMatch(expiresAtLabel)) {
        return const KeyValidationResult(
          valid: false,
          message: 'La llave no tiene una fecha de vigencia válida.',
        );
      }
      final referenceDate = _formatYyyyMmDd(
        (res.serverTimeUtc ?? DateTime.now().toUtc()).toLocal(),
      );
      if (expiresAtLabel.compareTo(referenceDate) < 0) {
        return KeyValidationResult(
          valid: false,
          message: 'Esta llave expiró el $expiresAtLabel.',
        );
      }
    }

    return KeyValidationResult(
      valid: true,
      license: LicenseInfo(
        code: code,
        appId: appId,
        expiresAtLabel:
            expiresAtLabel.toUpperCase() == 'LIFETIME' ? 'LIFETIME' : expiresAtLabel,
      ),
      message: 'Llave verificada correctamente.',
    );
  }

  @override
  Future<String?> loadSavedKey() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_kSavedLicenseKey);
    if (saved == null || saved.trim().isEmpty) return null;
    return normalizeCode(saved);
  }

  @override
  Future<void> saveKey(String code) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kSavedLicenseKey, normalizeCode(code));
  }

  @override
  Future<void> clearSavedKey() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kSavedLicenseKey);
  }

  Future<_HttpJsonResponse> _getJson(Uri uri) async {
    final client = HttpClient()..connectionTimeout = _timeout;
    try {
      final request = await client.getUrl(uri).timeout(_timeout);
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      request.headers.set(HttpHeaders.cacheControlHeader, 'no-cache');

      final response = await request.close().timeout(_timeout);
      final rawBody = await response.transform(utf8.decoder).join().timeout(_timeout);
      final dateHeader = response.headers.value(HttpHeaders.dateHeader);
      DateTime? serverTimeUtc;
      if (dateHeader != null) {
        try {
          serverTimeUtc = HttpDate.parse(dateHeader).toUtc();
        } catch (_) {}
      }

      Map<String, dynamic>? parsed;
      if (rawBody.isNotEmpty) {
        try {
          final decoded = jsonDecode(rawBody);
          if (decoded is Map<String, dynamic>) {
            parsed = decoded;
          }
        } catch (_) {}
      }

      final isServerTransient = response.statusCode >= 500;
      return _HttpJsonResponse(
        statusCode: response.statusCode,
        body: parsed,
        serverTimeUtc: serverTimeUtc,
        networkError: isServerTransient,
      );
    } on TimeoutException {
      return const _HttpJsonResponse(statusCode: 0, networkError: true);
    } on SocketException {
      return const _HttpJsonResponse(statusCode: 0, networkError: true);
    } on HttpException {
      return const _HttpJsonResponse(statusCode: 0, networkError: true);
    } catch (_) {
      return const _HttpJsonResponse(statusCode: 0, networkError: true);
    } finally {
      client.close(force: true);
    }
  }

  Map<String, dynamic> _extractFields(Map<String, dynamic> doc) {
    final raw = doc['fields'];
    if (raw is Map<String, dynamic>) return raw;
    return const {};
  }

  String? _readString(Map<String, dynamic> fields, String key) {
    final entry = fields[key];
    if (entry is Map<String, dynamic>) {
      final value = entry['stringValue'];
      if (value is String) return value;
    }
    return null;
  }

  bool? _readBool(Map<String, dynamic> fields, String key) {
    final entry = fields[key];
    if (entry is Map<String, dynamic>) {
      final value = entry['booleanValue'];
      if (value is bool) return value;
    }
    return null;
  }

  String _formatYyyyMmDd(DateTime dt) {
    final y = dt.year.toString().padLeft(4, '0');
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    return '$y-$m-$d';
  }
}

class _HttpJsonResponse {
  final int statusCode;
  final Map<String, dynamic>? body;
  final DateTime? serverTimeUtc;
  final bool networkError;

  const _HttpJsonResponse({
    required this.statusCode,
    this.body,
    this.serverTimeUtc,
    this.networkError = false,
  });
}
