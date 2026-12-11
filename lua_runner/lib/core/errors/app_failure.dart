sealed class AppFailure implements Exception {
  final String message;
  const AppFailure(this.message);
}

final class PrivilegeFailure extends AppFailure {
  const PrivilegeFailure(super.message);
}

final class StorageFailure extends AppFailure {
  const StorageFailure(super.message);
}

final class BridgeFailure extends AppFailure {
  const BridgeFailure(super.message);
}

final class ValidationFailure extends AppFailure {
  const ValidationFailure(super.message);
}
