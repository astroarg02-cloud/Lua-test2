class Seis6Config {
  Seis6Config._();

  static const String projectId = 'hardy-realm-3lcf1';
  static const String databaseId =
      'ai-studio-fivecitymobileop-506103e3-7d77-44d4-b52e-c6f278f10196';
  static const String appId = 'lua6';
  static const String apiKey = String.fromEnvironment(
    'SEIS6_FIREBASE_API_KEY',
    defaultValue: 'AIzaSyBLu0n-HmAusJiGwTRZixBmfcUD24vtTOw',
  );

  static Uri nativeAppUri() {
    return Uri.https(
      'firestore.googleapis.com',
      '/v1/projects/$projectId/databases/$databaseId/documents/nativeApps/$appId',
      {'key': apiKey},
    );
  }

  static Uri licenseKeyUri(String normalizedCode) {
    return Uri.https(
      'firestore.googleapis.com',
      '/v1/projects/$projectId/databases/$databaseId/documents/licenseKeys/$normalizedCode',
      {'key': apiKey},
    );
  }
}
