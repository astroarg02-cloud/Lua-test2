import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/errors/app_failure.dart';
import '../../core/logging/app_logger.dart';
import '../../domain/entities/app_settings.dart';
import '../../domain/entities/console_entry.dart';
import '../../domain/entities/game_info.dart';
import '../../domain/entities/injection_status.dart';
import '../../domain/entities/lua_script.dart';
import '../../domain/entities/privilege_status.dart';
import '../../domain/repositories/native_bridge_repository.dart';
import '../../domain/repositories/script_repository.dart';
import '../../domain/repositories/settings_repository.dart';
import '../../platform/channels/method_channel_bridge.dart';
import '../../platform/storage/local_script_repository.dart';
import '../../platform/storage/prefs_settings_repository.dart';

final loggerProvider = Provider<AppLogger>((ref) => AppLogger());

final nativeBridgeProvider = Provider<NativeBridgeRepository>(
  (ref) => MethodChannelBridge(),
);

final scriptRepositoryProvider = Provider<ScriptRepository>(
  (ref) => LocalScriptRepository(),
);

final settingsRepositoryProvider = Provider<SettingsRepository>(
  (ref) => PrefsSettingsRepository(),
);

class SettingsNotifier extends Notifier<AppSettings> {
  @override
  AppSettings build() {
    _load();
    return const AppSettings();
  }

  Future<void> _load() async {
    final loaded = await ref.read(settingsRepositoryProvider).load();
    ref.read(loggerProvider).minLevel = loaded.logLevel;
    state = loaded;
  }

  Future<void> update(AppSettings next) async {
    state = next;
    ref.read(loggerProvider).minLevel = next.logLevel;
    await ref.read(settingsRepositoryProvider).save(next);
  }
}

final settingsProvider = NotifierProvider<SettingsNotifier, AppSettings>(
  SettingsNotifier.new,
);

class ScriptsState {
  final List<LuaScript> items;
  final String? selectedId;
  final bool loading;
  final String? errorMessage;

  const ScriptsState({
    this.items = const [],
    this.selectedId,
    this.loading = false,
    this.errorMessage,
  });

  LuaScript? get selectedScript {
    if (selectedId == null) return null;
    for (final s in items) {
      if (s.id == selectedId) return s;
    }
    return null;
  }

  ScriptsState copyWith({
    List<LuaScript>? items,
    String? selectedId,
    bool clearSelection = false,
    bool? loading,
    String? errorMessage,
    bool clearError = false,
  }) {
    return ScriptsState(
      items: items ?? this.items,
      selectedId: clearSelection ? null : (selectedId ?? this.selectedId),
      loading: loading ?? this.loading,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class ScriptsNotifier extends Notifier<ScriptsState> {
  @override
  ScriptsState build() {
    refresh();
    return const ScriptsState(loading: true);
  }

  Future<void> refresh() async {
    try {
      final list = await ref.read(scriptRepositoryProvider).listScripts();
      state = state.copyWith(
        items: list,
        loading: false,
        clearError: true,
        selectedId: list.any((e) => e.id == state.selectedId)
            ? state.selectedId
            : (list.isNotEmpty ? list.first.id : null),
      );
    } on AppFailure catch (e) {
      state = state.copyWith(loading: false, errorMessage: e.message);
    }
  }

  void select(String id) {
    state = state.copyWith(selectedId: id, clearError: true);
  }

  Future<String?> importFromFile() async {
    try {
      final script = await ref.read(scriptRepositoryProvider).importFromFilePicker();
      await refresh();
      state = state.copyWith(selectedId: script.id);
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> importFromText(String name, String content) async {
    try {
      final script = await ref
          .read(scriptRepositoryProvider)
          .importFromText(name: name, content: content);
      await refresh();
      state = state.copyWith(selectedId: script.id);
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> rename(LuaScript script, String newName) async {
    try {
      final updated = await ref.read(scriptRepositoryProvider).renameScript(script, newName);
      await refresh();
      state = state.copyWith(selectedId: updated.id);
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> delete(LuaScript script) async {
    try {
      await ref.read(scriptRepositoryProvider).deleteScript(script);
      final wasSelected = state.selectedId == script.id;
      await refresh();
      if (wasSelected && state.items.isEmpty) {
        state = state.copyWith(clearSelection: true);
      }
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }
}

final scriptsProvider = NotifierProvider<ScriptsNotifier, ScriptsState>(
  ScriptsNotifier.new,
);

class EnvironmentState {
  final PrivilegeStatus privilege;
  final List<GameInfo> games;
  final InjectionStatus injection;
  final bool batteryIgnored;
  final List<ConsoleEntry> console;
  final String? lastError;

  const EnvironmentState({
    this.privilege = const PrivilegeStatus.initial(),
    this.games = const [],
    this.injection = const InjectionStatus(),
    this.batteryIgnored = false,
    this.console = const [],
    this.lastError,
  });

  GameInfo? selectedGame(String packageName) {
    for (final g in games) {
      if (g.packageName == packageName) return g;
    }
    return null;
  }

  EnvironmentState copyWith({
    PrivilegeStatus? privilege,
    List<GameInfo>? games,
    InjectionStatus? injection,
    bool? batteryIgnored,
    List<ConsoleEntry>? console,
    String? lastError,
    bool clearError = false,
  }) {
    return EnvironmentState(
      privilege: privilege ?? this.privilege,
      games: games ?? this.games,
      injection: injection ?? this.injection,
      batteryIgnored: batteryIgnored ?? this.batteryIgnored,
      console: console ?? this.console,
      lastError: clearError ? null : (lastError ?? this.lastError),
    );
  }
}

class EnvironmentNotifier extends Notifier<EnvironmentState> {
  Timer? _pollTimer;
  StreamSubscription<Map<String, dynamic>>? _eventSub;

  @override
  EnvironmentState build() {
    ref.onDispose(() {
      _pollTimer?.cancel();
      _eventSub?.cancel();
    });

    _subscribeEvents();
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) => refreshAll());
    Future.microtask(refreshAll);
    return const EnvironmentState();
  }

  void _subscribeEvents() {
    final bridge = ref.read(nativeBridgeProvider);
    final logger = ref.read(loggerProvider);

    _eventSub = bridge.eventsStream().listen((event) {
      final type = event['type'] as String?;
      final ts = DateTime.fromMillisecondsSinceEpoch(
        (event['timestamp'] as num?)?.toInt() ?? DateTime.now().millisecondsSinceEpoch,
      );

      if (type == 'console') {
        final entry = ConsoleEntry(
          stream: event['stream'] as String? ?? 'stdout',
          message: event['message'] as String? ?? '',
          timestamp: ts,
        );
        final updated = [...state.console, entry];
        if (updated.length > 400) {
          updated.removeRange(0, updated.length - 400);
        }
        state = state.copyWith(console: updated);
      } else if (type == 'state') {
        final running = event['running'] as bool? ?? false;
        final reason = event['reason'] as String?;
        state = state.copyWith(
          injection: InjectionStatus(
            isRunning: running,
            activeScriptName: event['scriptName'] as String?,
            targetPackage: event['targetPackage'] as String?,
            lastReason: reason,
          ),
        );
        if (reason != null && reason.isNotEmpty) {
          appendSystemConsole(reason);
        }
      } else if (type == 'log') {
        final level = AppLogLevel.fromWire(event['level'] as String?);
        final tag = event['tag'] as String? ?? 'Native';
        final msg = event['message'] as String? ?? '';
        logger.log(level, tag, msg);
      }
    });
  }

  void appendSystemConsole(String message) {
    final entry = ConsoleEntry(
      stream: 'system',
      message: message,
      timestamp: DateTime.now(),
    );
    state = state.copyWith(console: [...state.console, entry]);
  }

  void clearConsole() {
    state = state.copyWith(console: const []);
  }

  Future<void> refreshAll() async {
    final bridge = ref.read(nativeBridgeProvider);
    final settings = ref.read(settingsProvider);

    try {
      final priv = await bridge.checkPrivileges(settings.privilegeMode);
      final games = await bridge.inspectGames(settings.privilegeMode);
      final serviceStatus = await bridge.getServiceStatus();
      final batteryIgnored = await bridge.isBatteryOptimizationIgnored();

      state = state.copyWith(
        privilege: priv,
        games: games,
        injection: serviceStatus,
        batteryIgnored: batteryIgnored,
        clearError: true,
      );
    } on AppFailure catch (e) {
      state = state.copyWith(lastError: e.message);
    }
  }

  Future<String?> requestShizuku() async {
    try {
      final granted = await ref.read(nativeBridgeProvider).requestShizukuPermission();
      await refreshAll();
      return granted ? null : 'Permiso de Shizuku denegado.';
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> inject(LuaScript script) async {
    final bridge = ref.read(nativeBridgeProvider);
    final settings = ref.read(settingsProvider);

    await refreshAll();
    if (state.privilege.active == ActivePrivilege.none) {
      return state.privilege.message;
    }

    final game = state.selectedGame(settings.targetPackage);
    if (game == null || !game.installed) {
      return 'El paquete destino no está instalado en el dispositivo.';
    }
    if (!game.isRunning) {
      return 'El proceso de ${game.displayName} no está en ejecución.';
    }

    try {
      appendSystemConsole('Iniciando ${script.name} sobre ${game.packageName}');
      await bridge.startInjection(
        scriptPath: script.path,
        scriptName: script.name,
        targetPackage: settings.targetPackage,
        mode: settings.privilegeMode,
        keepAlive: settings.keepAliveInBackground,
        maxRetries: settings.watchdogRetries,
      );
      await refreshAll();
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> stop() async {
    try {
      await ref.read(nativeBridgeProvider).stopInjection();
      await refreshAll();
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }

  Future<String?> requestBatteryExclusion() async {
    try {
      await ref.read(nativeBridgeProvider).requestIgnoreBatteryOptimization();
      await Future.delayed(const Duration(milliseconds: 500));
      await refreshAll();
      return null;
    } on AppFailure catch (e) {
      return e.message;
    }
  }
}

final environmentProvider = NotifierProvider<EnvironmentNotifier, EnvironmentState>(
  EnvironmentNotifier.new,
);
