import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../domain/entities/access_state.dart';
import '../../domain/repositories/access_repository.dart';
import '../../platform/network/seis6_access_repository.dart';
import 'app_providers.dart';

final accessRepositoryProvider = Provider<AccessRepository>(
  (ref) => Seis6AccessRepository(),
);

class AccessNotifier extends Notifier<AccessState> {
  AppLifecycleListener? _lifecycleListener;
  bool _checking = false;

  @override
  AccessState build() {
    ref.onDispose(() {
      _lifecycleListener?.dispose();
    });

    _lifecycleListener = AppLifecycleListener(
      onResume: () {
        checkAccess(silentIfAuthorized: true);
      },
    );

    Future.microtask(() => checkAccess());
    return const AccessState(phase: AccessGatePhase.checking);
  }

  Future<void> checkAccess({bool silentIfAuthorized = false}) async {
    if (_checking) return;
    _checking = true;

    final wasAuthorized = state.canEnterApp;
    if (!silentIfAuthorized || !wasAuthorized) {
      state = state.copyWith(
        phase: AccessGatePhase.checking,
        clearStatusMessage: true,
        clearKeyError: true,
      );
    }

    final repo = ref.read(accessRepositoryProvider);

    try {
      final config = await repo.fetchAppConfig();
      if (config.isMaintenance) {
        await _stopRunningInjectionIfAny();
        state = AccessState(
          phase: AccessGatePhase.maintenance,
          requireKey: true,
          statusMessage: config.message,
        );
        return;
      }

      if (config.isNetworkError || !config.isActive) {
        if (!silentIfAuthorized || !wasAuthorized) {
          state = AccessState(
            phase: AccessGatePhase.networkError,
            requireKey: state.requireKey,
            statusMessage: config.message,
          );
        }
        return;
      }

      if (!config.requireKey) {
        state = const AccessState(
          phase: AccessGatePhase.freeAccess,
          requireKey: false,
          statusMessage: 'Acceso libre activo desde Seis6.',
        );
        return;
      }

      final savedKey = await repo.loadSavedKey();
      if (savedKey == null) {
        await _stopRunningInjectionIfAny();
        state = const AccessState(
          phase: AccessGatePhase.requiresKey,
          requireKey: true,
          statusMessage: 'Esta aplicación requiere una llave de acceso Seis6.',
        );
        return;
      }

      final validation = await repo.validateKey(savedKey);
      if (validation.valid && validation.license != null) {
        state = AccessState(
          phase: AccessGatePhase.authorizedWithKey,
          requireKey: true,
          activeLicense: validation.license,
          statusMessage: validation.message,
        );
        return;
      }

      if (validation.isNetworkError) {
        if (!silentIfAuthorized || !wasAuthorized) {
          state = AccessState(
            phase: AccessGatePhase.networkError,
            requireKey: true,
            statusMessage: validation.message,
          );
        }
        return;
      }

      await repo.clearSavedKey();
      await _stopRunningInjectionIfAny();
      state = AccessState(
        phase: AccessGatePhase.requiresKey,
        requireKey: true,
        keyErrorMessage: validation.message,
        statusMessage: 'Tu llave anterior ya no es válida.',
      );
    } finally {
      _checking = false;
    }
  }

  Future<bool> submitKey(String rawCode) async {
    if (state.isValidatingKey) return false;
    state = state.copyWith(
      isValidatingKey: true,
      clearKeyError: true,
    );

    final repo = ref.read(accessRepositoryProvider);
    try {
      final config = await repo.fetchAppConfig();
      if (config.isMaintenance) {
        state = AccessState(
          phase: AccessGatePhase.maintenance,
          requireKey: true,
          statusMessage: config.message,
        );
        return false;
      }

      if (config.isNetworkError || !config.isActive) {
        state = state.copyWith(
          isValidatingKey: false,
          keyErrorMessage: config.message,
        );
        return false;
      }

      if (!config.requireKey) {
        state = const AccessState(
          phase: AccessGatePhase.freeAccess,
          requireKey: false,
          statusMessage: 'Acceso libre activo desde Seis6.',
        );
        return true;
      }

      final res = await repo.validateKey(rawCode);
      if (res.valid && res.license != null) {
        await repo.saveKey(res.license!.code);
        state = AccessState(
          phase: AccessGatePhase.authorizedWithKey,
          requireKey: true,
          activeLicense: res.license,
          statusMessage: res.message,
        );
        return true;
      }

      state = state.copyWith(
        phase: AccessGatePhase.requiresKey,
        requireKey: true,
        isValidatingKey: false,
        keyErrorMessage: res.message,
      );
      return false;
    } finally {
      if (state.isValidatingKey) {
        state = state.copyWith(isValidatingKey: false);
      }
    }
  }

  Future<void> clearKeyAndLock() async {
    await ref.read(accessRepositoryProvider).clearSavedKey();
    await _stopRunningInjectionIfAny();
    await checkAccess();
  }

  Future<void> _stopRunningInjectionIfAny() async {
    try {
      final env = ref.read(environmentProvider);
      if (env.injection.isRunning) {
        await ref.read(environmentProvider.notifier).stop();
      }
    } catch (_) {}
  }
}

final accessProvider = NotifierProvider<AccessNotifier, AccessState>(
  AccessNotifier.new,
);
