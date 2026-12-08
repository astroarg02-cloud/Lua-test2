import 'package:flutter/foundation.dart';

enum AppLogLevel {
  debug(0, 'Depuración'),
  info(1, 'Información'),
  warn(2, 'Advertencia'),
  error(3, 'Error');

  final int priority;
  final String label;
  const AppLogLevel(this.priority, this.label);

  static AppLogLevel fromWire(String? value) {
    return AppLogLevel.values.firstWhere(
      (e) => e.name == value,
      orElse: () => AppLogLevel.info,
    );
  }
}

class AppLogger {
  AppLogLevel minLevel = AppLogLevel.info;

  void log(AppLogLevel level, String tag, String message) {
    if (level.priority < minLevel.priority) return;
    if (kDebugMode) {
      debugPrint('[${level.name.toUpperCase()}][$tag] $message');
    }
  }
}
