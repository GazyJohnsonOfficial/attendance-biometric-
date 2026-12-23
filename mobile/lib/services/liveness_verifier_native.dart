import 'package:camera/camera.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

import 'liveness_result.dart';

Future<LivenessVerification> verifyLivenessPhoto(
  XFile photo,
  String prompt,
) async {
  final detector = FaceDetector(
    options: FaceDetectorOptions(
      enableClassification: true,
      performanceMode: FaceDetectorMode.accurate,
    ),
  );

  try {
    final faces =
        await detector.processImage(InputImage.fromFilePath(photo.path));
    if (faces.length != 1) {
      return (
        supported: true,
        passed: false,
        message: faces.isEmpty
            ? 'No face was detected. Center your face and try again.'
            : 'More than one face was detected. Make sure only you are in frame.',
      );
    }

    final face = faces.single;
    final passed = switch (prompt) {
      'blink_twice' => (face.leftEyeOpenProbability ?? 1) < 0.25 &&
          (face.rightEyeOpenProbability ?? 1) < 0.25,
      'turn_head' ||
      'turn_head_left' ||
      'turn_head_right' =>
        (face.headEulerAngleY?.abs() ?? 0) >= 15,
      'smile' => (face.smilingProbability ?? 0) >= 0.6,
      'tilt_up' => (face.headEulerAngleX ?? 0) <= -15,
      'tilt_down' => (face.headEulerAngleX ?? 0) >= 15,
      _ => true,
    };

    return (
      supported: true,
      passed: passed,
      message: passed
          ? null
          : 'The requested face action was not detected. Follow the prompt and try again.',
    );
  } finally {
    await detector.close();
  }
}
