import '../../core/logging/app_logger.dart';
import '../../core/theme/app_theme.dart';
import 'privilege_status.dart';

class AppSettings {
  final PrivilegeMode privilegeMode;
  final String targetPackage;
  final bool keepAliveInBackground;
  final int watchdogRetries;
  final AppLogLevel logLevel;
  final AccentOption accent;

  const AppSettings({
    this.privilegeMode = PrivilegeMode.auto,
    this.targetPackage = 'com.dts.freefireth',
    this.keepAliveInBackground = true,
    this.watchdogRetries = 2,
    this.logLevel = AppLogLevel.info,
    this.accent = AccentOption.iosBlue,
  });

  AppSettings copyWith({
    PrivilegeMode? privilegeMode,
    String? targetPackage,
    bool? keepAliveInBackground,
    int? watchdogRetries,
    AppLogLevel? logLevel,
    AccentOption? accent,
  }) {
    return AppSettings(
      privilegeMode: privilegeMode ?? this.privilegeMode,
      targetPackage: targetPackage ?? this.targetPackage,
      keepAliveInBackground: keepAliveInBackground ?? this.keepAliveInBackground,
      watchdogRetries: watchdogRetries ?? this.watchdogRetries,
      logLevel: logLevel ?? this.logLevel,
      accent: accent ?? this.accent,
    );
  }
}
