import 'package:material_ui/material_ui.dart';

enum AccentOption {
  iosBlue('Azul', Color(0xFF007AFF)),
  indigo('Índigo', Color(0xFF5856D6)),
  teal('Turquesa', Color(0xFF30B0C7)),
  orange('Ámbar', Color(0xFFFF9500));

  final String label;
  final Color color;
  const AccentOption(this.label, this.color);

  static AccentOption fromName(String? name) {
    return AccentOption.values.firstWhere(
      (e) => e.name == name,
      orElse: () => AccentOption.iosBlue,
    );
  }
}

class AppTheme {
  static ThemeData build({
    required Brightness brightness,
    required Color accent,
  }) {
    final isDark = brightness == Brightness.dark;
    final scaffoldBg = isDark ? const Color(0xFF000000) : const Color(0xFFF2F2F7);
    final surfaceBg = isDark ? const Color(0xFF1C1C1E) : const Color(0xFFFFFFFF);
    final dividerColor = isDark ? const Color(0xFF38383A) : const Color(0xFFC6C6C8);

    final colorScheme = ColorScheme.fromSeed(
      seedColor: accent,
      brightness: brightness,
      primary: accent,
      surface: surfaceBg,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: scaffoldBg,
      dividerColor: dividerColor,
      dividerTheme: DividerThemeData(
        color: dividerColor,
        thickness: 0.5,
        space: 0.5,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: scaffoldBg,
        foregroundColor: isDark ? Colors.white : Colors.black,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: true,
        titleTextStyle: TextStyle(
          fontSize: 17,
          fontWeight: FontWeight.w600,
          color: isDark ? Colors.white : Colors.black,
          letterSpacing: -0.2,
        ),
      ),
      cardTheme: CardThemeData(
        color: surfaceBg,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
        ),
      ),
    );
  }
}
