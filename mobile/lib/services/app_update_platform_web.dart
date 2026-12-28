import 'dart:js_interop';
import 'app_update_platform_stub.dart';

@JS('window.location.reload')
external void _reloadWindow();

Future<InAppUpdateOutcome> performInAppUpdate({
  required String downloadUrl,
  void Function(double? progress)? onProgress,
}) async {
  onProgress?.call(1.0);
  _reloadWindow();
  return InAppUpdateOutcome.reloadedWeb;
}
