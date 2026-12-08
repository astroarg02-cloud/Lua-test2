import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'core/theme/app_theme.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/home_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: LuaRunnerApp()));
}

class LuaRunnerApp extends ConsumerWidget {
  const LuaRunnerApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);

    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Ejecutor Lua',
      locale: const Locale('es'),
      supportedLocales: const [Locale('es')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      themeMode: ThemeMode.system,
      theme: AppTheme.build(
        brightness: Brightness.light,
        accent: settings.accent.color,
      ),
      darkTheme: AppTheme.build(
        brightness: Brightness.dark,
        accent: settings.accent.color,
      ),
      home: const HomeScreen(),
    );
  }
}
