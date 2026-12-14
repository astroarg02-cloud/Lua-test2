import '../entities/game_info.dart';
import '../entities/injection_status.dart';
import '../entities/privilege_status.dart';

abstract interface class NativeBridgeRepository {
  Future<PrivilegeStatus> checkPrivileges(PrivilegeMode mode);
  Future<ShizukuRequestResult> requestShizukuPermission();
  Future<bool> openShizukuApp();
  Future<List<GameInfo>> inspectGames(PrivilegeMode mode, {String? targetPackage});
  Future<void> startInjection({
    required String scriptPath,
    required String scriptName,
    required String targetPackage,
    required PrivilegeMode mode,
    required bool keepAlive,
    required int maxRetries,
  });
  Future<void> stopInjection();
  Future<InjectionStatus> getServiceStatus();
  Future<bool> isBatteryOptimizationIgnored();
  Future<void> requestIgnoreBatteryOptimization();
  Stream<Map<String, dynamic>> eventsStream();
}
