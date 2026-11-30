import 'package:camera/camera.dart';

import 'liveness_result.dart';

Future<LivenessVerification> verifyLivenessPhoto(
  XFile photo,
  String prompt,
) async {
  return (
    supported: false,
    passed: false,
    message:
        'Automatic face checks are unavailable in the web app. This check-in will be sent for lecturer review.',
  );
}
