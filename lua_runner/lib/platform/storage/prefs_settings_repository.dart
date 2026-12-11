import 'package:shared_preferences/shared_preferences.dart';
import '../../core/logging/app_logger.dart';
import '../../core/theme/app_theme.dart';
import '../../domain/entities/app_settings.dart';
import '../../domain/entities/privilege_status.dart';
import '../../domain/repositories/settings_repository.dart';

class PrefsSettingsRepository implements SettingsRepository {
  static const _kMode = 'privilege_mode';
  static const _kTarget = 'target_package';
  static const _kKeepAlive = 'keep_alive_bg';
  static const _kRetries = 'watchdog_retries';
  static const _kLogLevel = 'log_level';
  static const _kAccent = 'accent_color';

  @override
  Future<AppSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    return AppSettings(
      privilegeMode: PrivilegeMode.fromWire(prefs.getString(_kMode)),
      targetPackage: prefs.getString(_kTarget) ?? 'com.dts.freefireth',
      keepAliveInBackground: prefs.getBool(_kKeepAlive) ?? true,
      watchdogRetries: (prefs.getInt(_kRetries) ?? 2).clamp(0, 5),
      logLevel: AppLogLevel.fromWire(prefs.getString(_kLogLevel)),
      accent: AccentOption.fromName(prefs.getString(_kAccent)),
    );
  }

  @override
  Future<void> save(AppSettings settings) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kMode, settings.privilegeMode.wire);
    await prefs.setString(_kTarget, settings.targetPackage);
    await prefs.setBool(_kKeepAlive, settings.keepAliveInBackground);
    await prefs.setInt(_kRetries, settings.watchdogRetries.clamp(0, 5));
    await prefs.setString(_kLogLevel, settings.logLevel.name);
    await prefs.setString(_kAccent, settings.accent.name);
  }
}
