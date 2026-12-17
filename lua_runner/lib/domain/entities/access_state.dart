enum AccessGatePhase {
  checking,
  freeAccess,
  requiresKey,
  authorizedWithKey,
  maintenance,
  networkError,
}

class LicenseInfo {
  final String code;
  final String appId;
  final String expiresAtLabel;

  const LicenseInfo({
    required this.code,
    required this.appId,
    required this.expiresAtLabel,
  });

  bool get isLifetime => expiresAtLabel.trim().toUpperCase() == 'LIFETIME';
}

class AccessState {
  final AccessGatePhase phase;
  final bool requireKey;
  final bool isValidatingKey;
  final LicenseInfo? activeLicense;
  final String? statusMessage;
  final String? keyErrorMessage;

  const AccessState({
    this.phase = AccessGatePhase.checking,
    this.requireKey = false,
    this.isValidatingKey = false,
    this.activeLicense,
    this.statusMessage,
    this.keyErrorMessage,
  });

  bool get canEnterApp =>
      phase == AccessGatePhase.freeAccess ||
      phase == AccessGatePhase.authorizedWithKey;

  AccessState copyWith({
    AccessGatePhase? phase,
    bool? requireKey,
    bool? isValidatingKey,
    LicenseInfo? activeLicense,
    bool clearLicense = false,
    String? statusMessage,
    bool clearStatusMessage = false,
    String? keyErrorMessage,
    bool clearKeyError = false,
  }) {
    return AccessState(
      phase: phase ?? this.phase,
      requireKey: requireKey ?? this.requireKey,
      isValidatingKey: isValidatingKey ?? this.isValidatingKey,
      activeLicense:
          clearLicense ? null : (activeLicense ?? this.activeLicense),
      statusMessage:
          clearStatusMessage ? null : (statusMessage ?? this.statusMessage),
      keyErrorMessage:
          clearKeyError ? null : (keyErrorMessage ?? this.keyErrorMessage),
    );
  }
}
