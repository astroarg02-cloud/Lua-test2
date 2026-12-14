enum PrivilegeMode {
  auto('auto', 'Automático'),
  shizuku('shizuku', 'Shizuku'),
  root('root', 'Root');

  final String wire;
  final String label;
  const PrivilegeMode(this.wire, this.label);

  static PrivilegeMode fromWire(String? value) {
    return PrivilegeMode.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => PrivilegeMode.auto,
    );
  }
}

enum ActivePrivilege {
  none('none'),
  shizuku('shizuku'),
  root('root');

  final String wire;
  const ActivePrivilege(this.wire);

  static ActivePrivilege fromWire(String? value) {
    return ActivePrivilege.values.firstWhere(
      (e) => e.wire == value,
      orElse: () => ActivePrivilege.none,
    );
  }
}

class PrivilegeStatus {
  final ActivePrivilege active;
  final bool shizukuInstalled;
  final bool shizukuRunning;
  final bool shizukuPermissionGranted;
  final bool rootAvailable;
  final String message;

  const PrivilegeStatus({
    required this.active,
    required this.shizukuInstalled,
    required this.shizukuRunning,
    required this.shizukuPermissionGranted,
    required this.rootAvailable,
    required this.message,
  });

  const PrivilegeStatus.initial()
      : active = ActivePrivilege.none,
        shizukuInstalled = false,
        shizukuRunning = false,
        shizukuPermissionGranted = false,
        rootAvailable = false,
        message = 'Comprobando privilegios...';
}

class ShizukuRequestResult {
  final bool granted;
  final bool needsManualGrant;
  final bool shizukuNotRunning;
  final bool shizukuInstalled;
  final String message;

  const ShizukuRequestResult({
    required this.granted,
    this.needsManualGrant = false,
    this.shizukuNotRunning = false,
    this.shizukuInstalled = true,
    this.message = '',
  });
}
