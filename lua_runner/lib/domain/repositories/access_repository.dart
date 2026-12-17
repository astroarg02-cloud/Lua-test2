import '../entities/access_state.dart';

class AppConfigFetchResult {
  final bool isActive;
  final bool requireKey;
  final bool isMaintenance;
  final bool isNetworkError;
  final String message;

  const AppConfigFetchResult({
    required this.isActive,
    required this.requireKey,
    required this.isMaintenance,
    required this.isNetworkError,
    required this.message,
  });
}

class KeyValidationResult {
  final bool valid;
  final bool isNetworkError;
  final LicenseInfo? license;
  final String message;

  const KeyValidationResult({
    required this.valid,
    this.isNetworkError = false,
    this.license,
    required this.message,
  });
}

abstract class AccessRepository {
  Future<AppConfigFetchResult> fetchAppConfig();
  Future<KeyValidationResult> validateKey(String rawCode);
  Future<String?> loadSavedKey();
  Future<void> saveKey(String code);
  Future<void> clearSavedKey();
}
