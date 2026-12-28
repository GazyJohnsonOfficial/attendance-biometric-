enum InAppUpdateOutcome { launchedInstaller, needsInstallPermission, reloadedWeb, unsupported }

Future<InAppUpdateOutcome> performInAppUpdate({
  required String downloadUrl,
  void Function(double? progress)? onProgress,
}) async {
  return InAppUpdateOutcome.unsupported;
}
