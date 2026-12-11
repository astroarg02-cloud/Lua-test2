class GameInfo {
  final String packageName;
  final String displayName;
  final bool installed;
  final String? versionName;
  final int? versionCode;
  final String? apkPath;
  final bool isRunning;
  final String? pid;

  const GameInfo({
    required this.packageName,
    required this.displayName,
    required this.installed,
    this.versionName,
    this.versionCode,
    this.apkPath,
    required this.isRunning,
    this.pid,
  });
}
