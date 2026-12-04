import unittest

import numpy as np

from face_engine import (
    analyze_turn_sequence,
    crop_detected_face,
    extract_feature,
    predict_presentation_attack,
)


class FakeDetector:
    def __init__(self, faces):
        self.faces = faces

    def setInputSize(self, size):
        self.input_size = size

    def detect(self, image):
        return None, self.faces


class FakeRecognizer:
    def alignCrop(self, image, face):
        return image

    def feature(self, image):
        return np.ones((1, 128), dtype=np.float32)


class FakeNetwork:
    def __init__(self, output):
        self.output = output
        self.input = None

    def setInput(self, value):
        self.input = value

    def forward(self):
        return self.output


class FaceEngineTests(unittest.TestCase):
    def test_extracts_one_face_embedding_and_returns_its_detection(self):
        image = np.zeros((100, 120, 3), dtype=np.uint8)
        face = np.asarray([20, 15, 50, 60, *([0] * 11)], dtype=np.float32)

        error, feature, detected_face = extract_feature(
            image,
            FakeDetector(np.asarray([face])),
            FakeRecognizer(),
        )

        self.assertIsNone(error)
        self.assertAlmostEqual(float(np.linalg.norm(feature)), 1.0, places=6)
        np.testing.assert_array_equal(detected_face, face)

    def test_rejects_missing_or_multiple_faces(self):
        image = np.zeros((100, 120, 3), dtype=np.uint8)

        self.assertEqual(
            extract_feature(image, FakeDetector(None), FakeRecognizer())[0],
            "NO_FACE",
        )
        self.assertEqual(
            extract_feature(
                image,
                FakeDetector(np.zeros((2, 15), dtype=np.float32)),
                FakeRecognizer(),
            )[0],
            "MULTIPLE_FACES",
        )

    def test_expands_and_clips_detected_face_crop(self):
        image = np.zeros((100, 100, 3), dtype=np.uint8)
        face = np.asarray([-5, 10, 30, 40], dtype=np.float32)

        crop = crop_detected_face(image, face)

        self.assertEqual(crop.shape, (42, 27, 3))

    def test_maps_model_classes_and_normalizes_rgb_input(self):
        face_crop = np.zeros((20, 30, 3), dtype=np.uint8)
        face_crop[:, :, 2] = 255
        network = FakeNetwork(np.asarray([[0.2, 0.8]], dtype=np.float32))

        prediction = predict_presentation_attack(face_crop, network)

        self.assertEqual(prediction, "spoof")
        self.assertEqual(network.input.shape, (1, 3, 128, 128))
        self.assertAlmostEqual(
            float(network.input[0, 0, 0, 0]),
            (255 - 151.2405) / 63.0105,
            places=5,
        )

    def test_tied_or_invalid_model_output_never_becomes_real(self):
        face_crop = np.zeros((20, 20, 3), dtype=np.uint8)

        self.assertEqual(
            predict_presentation_attack(
                face_crop,
                FakeNetwork(np.asarray([[0.5, 0.5]], dtype=np.float32)),
            ),
            "uncertain",
        )
        with self.assertRaises(RuntimeError):
            predict_presentation_attack(
                face_crop,
                FakeNetwork(np.asarray([[np.nan, 0.1]], dtype=np.float32)),
            )
        with self.assertRaises(RuntimeError):
            predict_presentation_attack(
                face_crop,
                FakeNetwork(np.asarray([[0.1]], dtype=np.float32)),
            )

    def test_turn_sequence_is_only_an_advisory_pose_signal(self):
        def face_with_nose_x(nose_x):
            return np.asarray(
                [
                    0,
                    0,
                    100,
                    100,
                    40,
                    40,
                    60,
                    40,
                    nose_x,
                    50,
                    42,
                    70,
                    58,
                    70,
                    0.99,
                ],
                dtype=np.float32,
            )

        self.assertEqual(
            analyze_turn_sequence(
                [
                    face_with_nose_x(50),
                    face_with_nose_x(56),
                    face_with_nose_x(50),
                ],
                "turn_head",
            ),
            "movement_observed",
        )
        self.assertEqual(
            analyze_turn_sequence(
                [
                    face_with_nose_x(50),
                    face_with_nose_x(51),
                    face_with_nose_x(50),
                ],
                "turn_head",
            ),
            "movement_not_observed",
        )
        self.assertEqual(
            analyze_turn_sequence(
                [
                    face_with_nose_x(50),
                    face_with_nose_x(56),
                    face_with_nose_x(58),
                ],
                "turn_head",
            ),
            "uncertain",
        )


if __name__ == "__main__":
    unittest.main()
