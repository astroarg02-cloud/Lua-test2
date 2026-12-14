import 'package:flutter/services.dart';
import '../../core/errors/app_failure.dart';
import '../../domain/entities/game_info.dart';
import '../../domain/entities/injection_status.dart';
import '../../domain/entities/privilege_status.dart';
import '../../domain/repositories/native_bridge_repository.dart';

class MethodChannelBridge implements NativeBridgeRepository {
  static const _methods = MethodChannel('com.luarunner.app/methods');
  static const _events = EventChannel('com.luarunner.app/events');

  @override
  Future<PrivilegeStatus> checkPrivileges(PrivilegeMode mode) async {
    try {
      final res = await _methods.invokeMapMethod<String, dynamic>(
        'checkPrivileges',
        {'mode': mode.wire},
      );
      if (res == null) {
        throw const BridgeFailure('Respuesta vacía al comprobar privilegios.');
      }
      return PrivilegeStatus(
        active: ActivePrivilege.fromWire(res['active'] as String?),
        shizukuInstalled: res['shizukuInstalled'] as bool? ?? false,
        shizukuRunning: res['shizukuRunning'] as bool? ?? false,
        shizukuPermissionGranted: res['shizukuPermissionGranted'] as bool? ?? false,
        rootAvailable: res['rootAvailable'] as bool? ?? false,
        message: res['message'] as String? ?? 'Estado desconocido',
      );
    } on PlatformException catch (e) {
      throw BridgeFailure(e.message ?? 'Error al comprobar privilegios.');
    }
  }

  @override
  Future<ShizukuRequestResult> requestShizukuPermission() async {
    try {
      final res = await _methods.invokeMapMethod<String, dynamic>(
        'requestShizukuPermission',
      );
      return ShizukuRequestResult(
        granted: res?['granted'] as bool? ?? false,
        needsManualGrant: res?['needsManualGrant'] as bool? ?? false,
        shizukuNotRunning: res?['shizukuNotRunning'] as bool? ?? false,
        shizukuInstalled: res?['shizukuInstalled'] as bool? ?? false,
        message: res?['message'] as String? ?? 'Permiso de Shizuku denegado.',
      );
    } on PlatformException catch (e) {
      throw PrivilegeFailure(e.message ?? 'No se pudo solicitar permiso a Shizuku.');
    }
  }

  @override
  Future<bool> openShizukuApp() async {
    try {
      return await _methods.invokeMethod<bool>('openShizukuApp') ?? false;
    } on PlatformException {
      return false;
    }
  }

  @override
  Future<List<GameInfo>> inspectGames(PrivilegeMode mode, {String? targetPackage}) async {
    try {
      final rawList = await _methods.invokeListMethod<dynamic>(
        'inspectGames',
        {
          'mode': mode.wire,
          if (targetPackage != null) 'targetPackage': targetPackage,
        },
      );
      if (rawList == null) return const [];
      return rawList.map((item) {
        final m = Map<String, dynamic>.from(item as Map);
        return GameInfo(
          packageName: m['packageName'] as String,
          displayName: m['displayName'] as String,
          installed: m['installed'] as bool? ?? false,
          versionName: m['versionName'] as String?,
          versionCode: (m['versionCode'] as num?)?.toInt(),
          apkPath: m['apkPath'] as String?,
          isRunning: m['isRunning'] as bool? ?? false,
          pid: m['pid'] as String?,
        );
      }).toList();
    } on PlatformException catch (e) {
      throw BridgeFailure(e.message ?? 'No se pudieron consultar los paquetes del sistema.');
    }
  }

  @override
  Future<void> startInjection({
    required String scriptPath,
    required String scriptName,
    required String targetPackage,
    required PrivilegeMode mode,
    required bool keepAlive,
    required int maxRetries,
  }) async {
    try {
      await _methods.invokeMethod('startInjection', {
        'scriptPath': scriptPath,
        'scriptName': scriptName,
        'targetPackage': targetPackage,
        'mode': mode.wire,
        'keepAlive': keepAlive,
        'maxRetries': maxRetries,
      });
    } on PlatformException catch (e) {
      throw BridgeFailure(e.message ?? 'No se pudo iniciar el servicio de ejecución.');
    }
  }

  @override
  Future<void> stopInjection() async {
    try {
      await _methods.invokeMethod('stopInjection');
    } on PlatformException catch (e) {
      throw BridgeFailure(e.message ?? 'No se pudo detener el servicio.');
    }
  }

  @override
  Future<InjectionStatus> getServiceStatus() async {
    try {
      final res = await _methods.invokeMapMethod<String, dynamic>('getServiceStatus');
      return InjectionStatus(
        isRunning: res?['running'] as bool? ?? false,
        activeScriptName: res?['scriptName'] as String?,
        targetPackage: res?['targetPackage'] as String?,
      );
    } on PlatformException {
      return const InjectionStatus();
    }
  }

  @override
  Future<bool> isBatteryOptimizationIgnored() async {
    try {
      return await _methods.invokeMethod<bool>('isBatteryOptimizationIgnored') ?? false;
    } on PlatformException {
      return false;
    }
  }

  @override
  Future<void> requestIgnoreBatteryOptimization() async {
    try {
      await _methods.invokeMethod('requestIgnoreBatteryOptimization');
    } on PlatformException catch (e) {
      throw BridgeFailure(e.message ?? 'No se pudo abrir los ajustes de batería.');
    }
  }

  @override
  Stream<Map<String, dynamic>> eventsStream() {
    return _events.receiveBroadcastStream().map(
          (event) => Map<String, dynamic>.from(event as Map),
        );
  }
}
