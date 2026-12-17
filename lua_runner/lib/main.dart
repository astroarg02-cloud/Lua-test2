import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'core/theme/app_theme.dart';
import 'domain/entities/access_state.dart';
import 'presentation/providers/access_provider.dart';
import 'presentation/providers/app_providers.dart';
import 'presentation/screens/access_gate_screen.dart';
import 'presentation/screens/home_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: LuaRunnerApp()));
}

class LuaRunnerApp extends ConsumerStatefulWidget {
  const LuaRunnerApp({super.key});

  @override
  ConsumerState<LuaRunnerApp> createState() => _LuaRunnerAppState();
}

class _LuaRunnerAppState extends ConsumerState<LuaRunnerApp> {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    ref.listen<AccessState>(accessProvider, (previous, next) {
      if ((previous?.canEnterApp ?? false) && !next.canEnterApp) {
        _navigatorKey.currentState?.popUntil((route) => route.isFirst);
      }
    });

    return MaterialApp(
      navigatorKey: _navigatorKey,
      debugShowCheckedModeBanner: false,
      title: 'Lua6',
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
      home: const _AccessGate(),
    );
  }
}

class _AccessGate extends ConsumerWidget {
  const _AccessGate();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider);
    if (access.canEnterApp) {
      return const HomeScreen();
    }
    return const AccessGateScreen();
  }
}
