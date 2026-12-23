import 'package:flutter/material.dart';
import '../services/api_service.dart';
import 's4_my_classes_screen.dart';
import 's3_face_capture_screen.dart';
import 'phone_setup_screen.dart';
import 'department_setup_screen.dart';

class RegistrationWelcomeScreen extends StatefulWidget {
  final ApiService api;
  const RegistrationWelcomeScreen({super.key, required this.api});

  @override
  State<RegistrationWelcomeScreen> createState() =>
      _RegistrationWelcomeScreenState();
}

class _RegistrationWelcomeScreenState
    extends State<RegistrationWelcomeScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fade;
  late final Animation<double> _slide;
  late final Animation<double> _scale;

  static const Color _deepNavy = Color(0xFF081140);
  static const Color _royalBlue = Color(0xFF2563EB);
  static const Color _rollcallOrange = Color(0xFFF59E0B);

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 800),
    );

    _fade = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOut),
    );

    _slide = Tween<double>(begin: 0.05, end: 0.0).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOutCubic),
    );

    _scale = Tween<double>(begin: 0.95, end: 1.0).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOutBack),
    );

    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _continue() {
    final user = widget.api.currentUser;
    if (user == null) {
      // If no user, go to classes screen (shouldn't happen)
      Navigator.of(context).pushReplacement(
        PageRouteBuilder(
          transitionDuration: const Duration(milliseconds: 420),
          pageBuilder: (_, __, ___) => S4MyClassesScreen(
            api: widget.api,
            studentIndex: '',
            user: null,
          ),
          transitionsBuilder: (_, animation, __, child) {
            final slide = Tween<Offset>(
              begin: const Offset(0.05, 0),
              end: Offset.zero,
            ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOutCubic));
            return FadeTransition(
              opacity: animation,
              child: SlideTransition(position: slide, child: child),
            );
          },
        ),
      );
      return;
    }

    // Determine next screen based on user state
    Widget nextScreen;
    if (!user.departmentActive) {
      // Department setup needed
      nextScreen = DepartmentSetupScreen(api: widget.api, user: user);
    } else if (user.phone?.trim().isEmpty == true) {
      // Phone setup needed
      nextScreen = PhoneSetupScreen(api: widget.api, user: user);
    } else if (!user.faceEnrolled && user.biometricConsentActive) {
      // Face enrollment needed
      nextScreen = S3FaceCaptureScreen(api: widget.api, user: user);
    } else {
      // Go to dashboard
      nextScreen = S4MyClassesScreen(
        api: widget.api,
        studentIndex: user.indexNumber,
        user: user,
      );
    }

    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 420),
        pageBuilder: (_, __, ___) => nextScreen,
        transitionsBuilder: (_, animation, __, child) {
          final slide = Tween<Offset>(
            begin: const Offset(0.05, 0),
            end: Offset.zero,
          ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOutCubic));
          return FadeTransition(
            opacity: animation,
            child: SlideTransition(position: slide, child: child),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _deepNavy,
      body: FadeTransition(
        opacity: _fade,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.05),
            end: Offset.zero,
          ).animate(_slide),
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 20),
              child: Column(
                children: [
                  // Skip button at top right
                  Align(
                    alignment: Alignment.topRight,
                    child: GestureDetector(
                      onTap: _continue,
                      child: Container(
                        padding:
                            const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.16),
                          borderRadius: BorderRadius.circular(22),
                          border:
                              Border.all(color: Colors.white.withValues(alpha: 0.26)),
                        ),
                        child: const Text(
                          'Skip',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                  ),

                  const Spacer(flex: 2),

                  // Illustration
                  AnimatedBuilder(
                    animation: _scale,
                    builder: (context, child) {
                      return Transform.scale(
                        scale: _scale.value,
                        child: child,
                      );
                    },
                    child: Container(
                      width: 280,
                      height: 280,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.08),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.school_rounded,
                        size: 140,
                        color: _rollcallOrange,
                      ),
                    ),
                  ),

                  const SizedBox(height: 40),

                  // Title
                  const Text(
                    'Thrilled to Join\nYour Learning Journey!',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 32,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      height: 1.12,
                      letterSpacing: -0.9,
                    ),
                  ),

                  const SizedBox(height: 16),

                  // Description
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Text(
                      'You have successfully registered! Now you can start attending classes, track your attendance, and stay connected with your learning community.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        color: Colors.white.withValues(alpha: 0.85),
                        height: 1.52,
                        fontWeight: FontWeight.w400,
                      ),
                    ),
                  ),

                  const Spacer(flex: 3),

                  // Continue button
                  GestureDetector(
                    onTap: _continue,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 18),
                      decoration: BoxDecoration(
                        color: _royalBlue,
                        borderRadius: BorderRadius.circular(28),
                        boxShadow: [
                          BoxShadow(
                            color: _royalBlue.withValues(alpha: 0.38),
                            blurRadius: 18,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.check_circle_rounded,
                            color: Colors.white,
                            size: 20,
                          ),
                          SizedBox(width: 12),
                          Text(
                            'Continue',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          SizedBox(width: 8),
                          Icon(
                            Icons.arrow_forward_rounded,
                            color: Colors.white,
                            size: 20,
                          ),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 20),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
