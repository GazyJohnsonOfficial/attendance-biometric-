import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../services/liveness_verifier.dart';
import '../theme/app_design.dart';
import '../widgets/error_result.dart';
import '../widgets/rollcall_page_loader.dart';
import 's4_my_classes_screen.dart';

class S3FaceCaptureScreen extends StatefulWidget {
  final ApiService api;
  final StudentUser user;
  const S3FaceCaptureScreen({super.key, required this.api, required this.user});

  @override
  State<S3FaceCaptureScreen> createState() => _S3FaceCaptureScreenState();
}

class _S3FaceCaptureScreenState extends State<S3FaceCaptureScreen>
    with SingleTickerProviderStateMixin {
  int _currentStep = 1;
  bool _isProcessing = false;
  Uint8List? _frontalPortraitBytes;
  CameraController? _cameraController;
  String? _cameraError;
  String? _captureMessage;

  late final AnimationController _scanController;
  late final Animation<double> _scanAnim;

  final List<Map<String, String>> _steps = [
    {
      'title': 'Center your face',
      'hint': 'Look directly into the viewfinder with good lighting.',
    },
    {
      'title': 'Turn head slightly left',
      'hint': 'Turn slowly until the guide aligns with your profile.',
    },
    {
      'title': 'Turn head slightly right',
      'hint': 'Keep your eyes visible without sunglasses or hats.',
    },
    {
      'title': 'Follow the final capture prompt',
      'hint': 'Close both eyes briefly before the final selfie capture.',
    },
  ];

  @override
  void initState() {
    super.initState();
    _scanController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2200),
    )..repeat(reverse: true);

    _scanAnim = Tween<double>(begin: 0.05, end: 0.95).animate(
      CurvedAnimation(parent: _scanController, curve: Curves.easeInOut),
    );
    _initializeCamera();
  }

  Future<void> _initializeCamera() async {
    try {
      final cameras = await availableCameras();
      if (cameras.isEmpty) {
        throw Exception('No camera is available on this device.');
      }
      final camera = cameras.firstWhere(
        (camera) => camera.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );
      final controller = CameraController(
        camera,
        ResolutionPreset.high,
        enableAudio: false,
      );
      await controller.initialize();
      if (!mounted) {
        await controller.dispose();
        return;
      }
      setState(() {
        _cameraController = controller;
        _cameraError = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _cameraError = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  @override
  void dispose() {
    _scanController.dispose();
    final controller = _cameraController;
    if (controller != null) unawaited(controller.dispose());
    super.dispose();
  }

  Future<void> _capturePose() async {
    if (_isProcessing) return;

    final controller = _cameraController;
    if (controller == null || !controller.value.isInitialized) {
      setState(() => _captureMessage =
          _cameraError ?? 'Waiting for camera access. Please try again.');
      return;
    }

    setState(() {
      _isProcessing = true;
      _captureMessage = null;
    });

    try {
      final photo = await controller.takePicture();
      final prompt = switch (_currentStep) {
        1 => 'portrait',
        2 => 'turn_head_left',
        3 => 'turn_head_right',
        _ => 'blink_twice',
      };
      final validation = await verifyLivenessPhoto(photo, prompt);
      if (validation.supported && !validation.passed) {
        setState(() {
          _isProcessing = false;
          _captureMessage = validation.message;
        });
        return;
      }

      if (_currentStep == 1) {
        final frontal = await photo.readAsBytes();
        if (frontal.isEmpty) {
          throw Exception('The captured portrait was empty. Please try again.');
        }
        _frontalPortraitBytes = frontal;
      }

      if (_currentStep < 4) {
        setState(() {
          _currentStep++;
          _isProcessing = false;
          _captureMessage = validation.message;
        });
        return;
      }

      final photoBytes = _frontalPortraitBytes ?? await photo.readAsBytes();
      if (photoBytes.isEmpty) {
        throw Exception('The captured portrait was empty. Please try again.');
      }
      final response = await widget.api.registerFacePortrait(
        photoBase64: base64Encode(photoBytes),
      );
      if (!mounted) return;
      final user = StudentUser(
        id: widget.user.id,
        indexNumber: widget.user.indexNumber,
        fullName: widget.user.fullName,
        email: widget.user.email,
        department: widget.user.department,
        departmentActive: widget.user.departmentActive,
        phone: widget.user.phone,
        faceEnrolled: true,
        biometricConsentActive: widget.user.biometricConsentActive,
        boundDeviceId: widget.user.boundDeviceId,
      );
      showAppToast(
        context,
        type: AppPopupType.success,
        title: 'Portrait Submitted',
        message: response['message'] ?? 'Portrait submitted for campus review.',
      );
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => S4MyClassesScreen(
            api: widget.api,
            studentIndex: widget.user.indexNumber,
            user: user,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isProcessing = false;
        _captureMessage = null;
      });
      showAppErrorDialog(
        context,
        title: 'Portrait could not be submitted',
        message: e.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _capturePose,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final stepInfo = _steps[_currentStep - 1];
    final isLastStep = _currentStep == 4;
    final cameraController = _cameraController;
    final cameraReady = cameraController?.value.isInitialized == true;

    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Use a real camera image; the web fallback leaves final identity
          // review to campus staff because ML Kit is mobile-only.
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color(0xFF1E293B),
                  Color(0xFF0F172A),
                  Color(0xFF020617),
                ],
              ),
            ),
            child: cameraReady
                ? LayoutBuilder(
                    builder: (context, constraints) {
                      final size = cameraController!.value.previewSize;
                      final aspectRatio = size!.height / size.width;
                      return Center(
                        child: AspectRatio(
                          aspectRatio: aspectRatio,
                          child: CameraPreview(cameraController),
                        ),
                      );
                    },
                  )
                : const RollcallCameraPlaceholder(
                    label: 'Preparing camera for enrollment...',
                  ),
          ),

          // ── Rounded Corner Viewfinder (Matching Image 3) ───────────────────
          Positioned.fill(
            child: Padding(
              padding: EdgeInsets.only(
                top: MediaQuery.of(context).padding.top + 80,
                bottom: MediaQuery.of(context).padding.bottom + 170,
                left: 28,
                right: 28,
              ),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  return Stack(
                    children: [
                      // Corner brackets
                      const Positioned.fill(
                        child: CustomPaint(
                          painter: _Image3CornerBracketPainter(
                            color: Colors.white,
                          ),
                        ),
                      ),

                      // Animated Laser Scan Curtain
                      AnimatedBuilder(
                        animation: _scanAnim,
                        builder: (context, child) {
                          final topPos =
                              constraints.maxHeight * _scanAnim.value;
                          return Positioned(
                            top: 0,
                            left: 0,
                            right: 0,
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  height: topPos,
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      begin: Alignment.topCenter,
                                      end: Alignment.bottomCenter,
                                      colors: [
                                        Colors.transparent,
                                        Colors.white.withValues(alpha: 0.08),
                                      ],
                                    ),
                                  ),
                                ),
                                Container(
                                  height: 2.5,
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.9),
                                    boxShadow: [
                                      BoxShadow(
                                        color:
                                            Colors.white.withValues(alpha: 0.6),
                                        blurRadius: 10,
                                        spreadRadius: 2,
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    ],
                  );
                },
              ),
            ),
          ),

          // ── Top Navigation Bar: Circular White Buttons ──────────────────────
          Positioned(
            top: MediaQuery.of(context).padding.top + 12,
            left: 20,
            right: 20,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                GestureDetector(
                  onTap: () => Navigator.pop(context),
                  child: Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.white,
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.2),
                          blurRadius: 10,
                          offset: const Offset(0, 3),
                        ),
                      ],
                    ),
                    child: const Icon(
                      Icons.chevron_left_rounded,
                      color: Color(0xFF111827),
                      size: 26,
                    ),
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.55),
                    borderRadius: BorderRadius.circular(20),
                    border:
                        Border.all(color: Colors.white.withValues(alpha: 0.15)),
                  ),
                  child: const Text(
                    'Face Enrollment',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                const SizedBox(width: 44),
              ],
            ),
          ),

          // ── Top Instruction Capsule ─────────────────────────────────────────
          Positioned(
            top: MediaQuery.of(context).padding.top + 76,
            left: 32,
            right: 32,
            child: Column(
              children: [
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.6),
                    borderRadius: BorderRadius.circular(22),
                    border:
                        Border.all(color: Colors.white.withValues(alpha: 0.1)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.face_retouching_natural,
                        color: Colors.white,
                        size: 16,
                      ),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          'Step $_currentStep of 4: ${stepInfo['title']!}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  stepInfo['hint']!,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.8),
                    fontSize: 12,
                  ),
                ),
              ],
            ),
          ),

          if (_cameraError != null)
            Positioned.fill(
              child: ColoredBox(
                color: Colors.black.withValues(alpha: 0.72),
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(24),
                    child: AppErrorState(
                      title: 'Camera unavailable',
                      message: _cameraError!,
                      actionLabel: 'Try Again',
                      onAction: _initializeCamera,
                    ),
                  ),
                ),
              ),
            )
          else if (_captureMessage != null)
            Positioned(
              left: 28,
              right: 28,
              bottom: 116,
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.72),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  _captureMessage!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 12),
                ),
              ),
            ),

          // ── Bottom Panel: Step Dots & Single Sleek Black Circular Trigger ───
          Positioned(
            bottom: MediaQuery.of(context).padding.bottom + 16,
            left: 20,
            right: 20,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Step Dots
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: List.generate(4, (index) {
                    final isActive = index < _currentStep;
                    return AnimatedContainer(
                      duration: const Duration(milliseconds: 250),
                      margin: const EdgeInsets.symmetric(horizontal: 4),
                      width: isActive ? 22 : 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: isActive ? Colors.white : Colors.white24,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    );
                  }),
                ),
                const SizedBox(height: 18),

                // Sleek Circular Trigger (Exact Match Image 3)
                GestureDetector(
                  onTap: _isProcessing || !cameraReady ? null : _capturePose,
                  child: Container(
                    width: 72,
                    height: 72,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: kAppBlack,
                      border: Border.all(
                          color: Colors.white.withValues(alpha: 0.2), width: 2),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.5),
                          blurRadius: 24,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    child: _isProcessing
                        ? const Center(
                            child: SizedBox(
                              width: 26,
                              height: 26,
                              child: CircularProgressIndicator(
                                color: Colors.white,
                                strokeWidth: 2.5,
                              ),
                            ),
                          )
                        : Icon(
                            isLastStep
                                ? Icons.check_rounded
                                : Icons.crop_free_rounded,
                            color: Colors.white,
                            size: 32,
                          ),
                  ),
                ),
                const SizedBox(height: 12),

                Text(
                  isLastStep ? 'Capture & submit portrait' : 'Capture pose',
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.8),
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Your face template is encrypted for server-side check-in matching. Check-ins still require lecturer review until server-side liveness is verified.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Colors.white.withValues(alpha: 0.5),
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ── Corner Brackets from Image 3 ─────────────────────────────────────────────
class _Image3CornerBracketPainter extends CustomPainter {
  final Color color;
  const _Image3CornerBracketPainter({required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 2.4
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;

    const r = 26.0;
    const len = 44.0;

    // Top-left
    final tl = Path()
      ..moveTo(0, len)
      ..lineTo(0, r)
      ..arcToPoint(const Offset(r, 0), radius: const Radius.circular(r))
      ..lineTo(len, 0);
    canvas.drawPath(tl, paint);

    // Top-right
    final tr = Path()
      ..moveTo(size.width - len, 0)
      ..lineTo(size.width - r, 0)
      ..arcToPoint(Offset(size.width, r), radius: const Radius.circular(r))
      ..lineTo(size.width, len);
    canvas.drawPath(tr, paint);

    // Bottom-left
    final bl = Path()
      ..moveTo(0, size.height - len)
      ..lineTo(0, size.height - r)
      ..arcToPoint(Offset(r, size.height),
          radius: const Radius.circular(r), clockwise: false)
      ..lineTo(len, size.height);
    canvas.drawPath(bl, paint);

    // Bottom-right
    final br = Path()
      ..moveTo(size.width - len, size.height)
      ..lineTo(size.width - r, size.height)
      ..arcToPoint(Offset(size.width, size.height - r),
          radius: const Radius.circular(r), clockwise: false)
      ..lineTo(size.width, size.height - len);
    canvas.drawPath(br, paint);
  }

  @override
  bool shouldRepaint(_Image3CornerBracketPainter old) => old.color != color;
}
