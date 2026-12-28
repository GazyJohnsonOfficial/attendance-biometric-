import 'dart:io';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'app_update_platform_stub.dart';

const MethodChannel _updaterChannel =
    MethodChannel('com.school.attendance.student/updater');

Future<InAppUpdateOutcome> performInAppUpdate({
  required String downloadUrl,
  void Function(double? progress)? onProgress,
}) async {
  if (!Platform.isAndroid) {
    return InAppUpdateOutcome.unsupported;
  }

  final cacheDir =
      await _updaterChannel.invokeMethod<String>('getCacheDir');
  if (cacheDir == null || cacheDir.isEmpty) {
    throw Exception('Could not access app download cache directory.');
  }

  final apkFile = File('$cacheDir/rollcallgo-update.apk');
  if (await apkFile.exists()) {
    await apkFile.delete();
  }

  final client = http.Client();
  IOSink? sink;
  try {
    final request = http.Request('GET', Uri.parse(downloadUrl));
    final response = await client
        .send(request)
        .timeout(const Duration(seconds: 30));
    if (response.statusCode >= 400) {
      throw Exception(
          'Update server returned HTTP ${response.statusCode}.');
    }

    final total = response.contentLength ?? 0;
    var received = 0;
    sink = apkFile.openWrite();
    await for (final chunk in response.stream) {
      sink.add(chunk);
      received += chunk.length;
      if (total > 0 && onProgress != null) {
        onProgress((received / total).clamp(0.0, 1.0));
      } else if (onProgress != null) {
        onProgress(null);
      }
    }
    await sink.flush();
    await sink.close();
    sink = null;
  } finally {
    await sink?.close();
    client.close();
  }

  final status = await _updaterChannel.invokeMethod<String>(
    'installApk',
    {'path': apkFile.path},
  );
  if (status == 'needs_permission') {
    return InAppUpdateOutcome.needsInstallPermission;
  }
  return InAppUpdateOutcome.launchedInstaller;
}
