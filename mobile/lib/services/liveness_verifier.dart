import 'package:camera/camera.dart';

import 'liveness_result.dart';
import 'liveness_verifier_stub.dart'
    if (dart.library.io) 'liveness_verifier_native.dart' as implementation;

Future<LivenessVerification> verifyLivenessPhoto(
  XFile photo,
  String prompt,
) {
  return implementation.verifyLivenessPhoto(photo, prompt);
}
