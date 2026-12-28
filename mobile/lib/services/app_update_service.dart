import 'api_service.dart';
import 'app_update_platform_stub.dart' show InAppUpdateOutcome;
import 'app_update_platform_stub.dart'
    if (dart.library.js_interop) 'app_update_platform_web.dart'
    if (dart.library.io) 'app_update_platform_io.dart' as platform_updater;

export 'app_update_platform_stub.dart' show InAppUpdateOutcome;

class AppReleaseInfo {
  final String version;
  final int buildNumber;
  final String downloadUrl;
  final String releaseNotes;
  final bool mandatory;

  const AppReleaseInfo({
    required this.version,
    required this.buildNumber,
    required this.downloadUrl,
    required this.releaseNotes,
    required this.mandatory,
  });

  factory AppReleaseInfo.fromJson(Map<String, dynamic> json) {
    final rawBuild = json['buildNumber'];
    final parsedBuild = rawBuild is num
        ? rawBuild.toInt()
        : int.tryParse(rawBuild?.toString() ?? '') ?? 0;
    return AppReleaseInfo(
      version: (json['version'] ?? '').toString(),
      buildNumber: parsedBuild,
      downloadUrl: (json['downloadUrl'] ?? '').toString(),
      releaseNotes: (json['releaseNotes'] ??
              'A newer Rollcallgo update is ready with improvements and fixes.')
          .toString(),
      mandatory: json['mandatory'] == true,
    );
  }
}

class AppUpdateService {
  static const String currentVersion = String.fromEnvironment(
    'APP_VERSION',
    defaultValue: '1.1.2',
  );
  static const int currentBuildNumber = int.fromEnvironment(
    'APP_BUILD_NUMBER',
    defaultValue: 3,
  );

  static Future<AppReleaseInfo?> checkForAvailableUpdate(ApiService api) async {
    try {
      final json = await api.getLatestAppVersion();
      final info = AppReleaseInfo.fromJson(json);
      if (info.buildNumber > currentBuildNumber) {
        return info;
      }
    } catch (_) {}
    return null;
  }

  static Future<InAppUpdateOutcome> installUpdate({
    required AppReleaseInfo release,
    void Function(double? progress)? onProgress,
  }) {
    return platform_updater.performInAppUpdate(
      downloadUrl: release.downloadUrl,
      onProgress: onProgress,
    );
  }
}
