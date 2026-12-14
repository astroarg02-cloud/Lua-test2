import 'dart:async';
import 'package:flutter/widgets.dart';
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
  Timer? _consoleFlushTimer;
  StreamSubscription<Map<String, dynamic>>? _eventSub;
  AppLifecycleListener? _lifecycleListener;
  final List<ConsoleEntry> _pendingConsole = [];
  bool _isForeground = true;
  bool _isRefreshing = false;
  bool _refreshPending = false;

  @override
  EnvironmentState build() {
    ref.onDispose(() {
      _pollTimer?.cancel();
      _consoleFlushTimer?.cancel();
      _eventSub?.cancel();
      _lifecycleListener?.dispose();
    });

    _lifecycleListener = AppLifecycleListener(
      onResume: _onForeground,
      onPause: _onBackground,
      onHide: _onBackground,
      onInactive: _onBackground,
    );

    _subscribeEvents();
    _startPolling();
    Future.microtask(refreshAll);
    return const EnvironmentState();
  }

  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_isForeground) {
        refreshAll();
      }
    });
  }

  void _onBackground() {
    _isForeground = false;
    _pollTimer?.cancel();
    _pollTimer = null;
    _consoleFlushTimer?.cancel();
    _consoleFlushTimer = null;
  }

  void _onForeground() {
    _isForeground = true;
    _flushConsole();
    _startPolling();
    refreshAll();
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
        _pendingConsole.add(entry);
        if (_pendingConsole.length > 250) {
          _pendingConsole.removeRange(0, _pendingConsole.length - 250);
        }
        if (_isForeground) {
          _consoleFlushTimer ??= Timer(const Duration(milliseconds: 200), _flushConsole);
        }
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
      } else if (type == 'privilege') {
        refreshAll();
      } else if (type == 'log') {
        final level = AppLogLevel.fromWire(event['level'] as String?);
        final tag = event['tag'] as String? ?? 'Native';
        final msg = event['message'] as String? ?? '';
        logger.log(level, tag, msg);
      }
    });
  }

  void _flushConsole() {
    _consoleFlushTimer?.cancel();
    _consoleFlushTimer = null;
    if (_pendingConsole.isEmpty) return;

    final combined = [...state.console, ..._pendingConsole];
    _pendingConsole.clear();
    if (combined.length > 250) {
      combined.removeRange(0, combined.length - 250);
    }
    state = state.copyWith(console: combined);
  }

  void appendSystemConsole(String message) {
    final entry = ConsoleEntry(
      stream: 'system',
      message: message,
      timestamp: DateTime.now(),
    );
    final updated = [...state.console, entry];
    if (updated.length > 250) {
      updated.removeRange(0, updated.length - 250);
    }
    state = state.copyWith(console: updated);
  }

  void clearConsole() {
    _pendingConsole.clear();
    state = state.copyWith(console: const []);
  }

  Future<void> refreshAll() async {
    if (_isRefreshing) {
      _refreshPending = true;
      return;
    }
    _isRefreshing = true;
    final bridge = ref.read(nativeBridgeProvider);
    final settings = ref.read(settingsProvider);

    try {
      final priv = await bridge.checkPrivileges(settings.privilegeMode);
      final games = await bridge.inspectGames(
        settings.privilegeMode,
        targetPackage: settings.targetPackage,
      );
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
    } finally {
      _isRefreshing = false;
      if (_refreshPending) {
        _refreshPending = false;
        Future.microtask(refreshAll);
      }
    }
  }

  Future<ShizukuRequestResult> requestShizuku() async {
    try {
      final res = await ref.read(nativeBridgeProvider).requestShizukuPermission();
      await refreshAll();
      return res;
    } on AppFailure catch (e) {
      return ShizukuRequestResult(
        granted: false,
        message: e.message,
      );
    }
  }

  Future<bool> openShizukuApp() async {
    return ref.read(nativeBridgeProvider).openShizukuApp();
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
