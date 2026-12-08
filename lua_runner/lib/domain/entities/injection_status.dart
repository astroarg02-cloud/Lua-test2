class InjectionStatus {
  final bool isRunning;
  final String? activeScriptName;
  final String? targetPackage;
  final String? lastReason;

  const InjectionStatus({
    this.isRunning = false,
    this.activeScriptName,
    this.targetPackage,
    this.lastReason,
  });
}
