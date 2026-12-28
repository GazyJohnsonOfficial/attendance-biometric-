import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import 'department_setup_screen.dart';
import 'onboarding_screen.dart';
import 'phone_setup_screen.dart';
import 's3_face_capture_screen.dart';
import 's4_my_classes_screen.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _launchController;
  late final Animation<double> _bgSlideX;
  late final Animation<double> _logoRevealWidth;
  late final Animation<double> _logoSlideInX;
  late final Animation<double> _logoSlideOutX;
  late final Animation<double> _logoOpacity;
  late final Animation<double> _exitToWhite;

  bool _navigated = false;
  bool _precached = false;
  bool _sessionCheckStarted = false;

  @override
  void initState() {
    super.initState();

    _launchController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 3800),
    );

    // Smooth continuous left-to-right glide across the entire launch
    _bgSlideX = Tween<double>(begin: -0.06, end: 0.06).animate(
      CurvedAnimation(
        parent: _launchController,
        curve: Curves.easeInOutSine,
      ),
    );

    // Left-to-right reveal & slide for the logo (runs together with bg glide)
    _logoRevealWidth = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(
        parent: _launchController,
        curve: const Interval(0.08, 0.40, curve: Curves.easeOutCubic),
      ),
    );
    _logoSlideInX = Tween<double>(begin: -0.06, end: 0.0).animate(
      CurvedAnimation(
        parent: _launchController,
        curve: const Interval(0.08, 0.40, curve: Curves.easeOutCubic),
      ),
    );

    // Synchronized exit to the right + fade out
    _logoSlideOutX = Tween<double>(begin: 0.0, end: 0.08).animate(
      CurvedAnimation(
        parent: _launchController,
        curve: const Interval(0.72, 0.94, curve: Curves.easeInCubic),
      ),
    );
    _logoOpacity = TweenSequence<double>([
      TweenSequenceItem(tween: ConstantTween<double>(1.0), weight: 72),
      TweenSequenceItem(
        tween: Tween<double>(begin: 1.0, end: 0.0)
            .chain(CurveTween(curve: Curves.easeOut)),
        weight: 22,
      ),
      TweenSequenceItem(tween: ConstantTween<double>(0.0), weight: 6),
    ]).animate(_launchController);

    // Seamless fade to solid white before instant route swap (zero route-fade glitch)
    _exitToWhite = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(
        parent: _launchController,
        curve: const Interval(0.76, 0.95, curve: Curves.easeInOut),
      ),
    );

    _launchController.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        _goToOnboarding();
      }
    });

    _launchController.forward();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_precached) {
      _precached = true;
      precacheImage(const AssetImage('assets/images/splash_animated_bg.jpg'), context);
      precacheImage(const AssetImage('assets/images/rollcallgo_logo.png'), context);
      // Precache onboarding photos during splash so transition has zero image-decode pop
      precacheImage(const AssetImage('assets/images/onboard_user_1.png'), context);
      precacheImage(const AssetImage('assets/images/onboard_user_2.png'), context);
      precacheImage(const AssetImage('assets/images/onboard_user_3.png'), context);
    }
    if (!_sessionCheckStarted) {
      _sessionCheckStarted = true;
      _tryRestoreSession();
    }
  }

  Future<void> _tryRestoreSession() async {
    try {
      final api = Provider.of<ApiService>(context, listen: false);
      final user = await api.restoreSession();
      if (!mounted || _navigated || user == null) return;
      _navigateToAuthenticatedHome(api, user);
    } catch (_) {
      // Fall back to standard splash -> onboarding flow if no stored session.
    }
  }

  void _navigateToAuthenticatedHome(ApiService api, StudentUser user) {
    if (!mounted || _navigated) return;
    _navigated = true;
    final Widget destination;
    if (!user.departmentActive) {
      destination = DepartmentSetupScreen(api: api, user: user);
    } else if (user.phone?.trim().isNotEmpty != true) {
      destination = PhoneSetupScreen(api: api, user: user);
    } else if (!user.faceEnrolled && user.biometricConsentActive) {
      destination = S3FaceCaptureScreen(api: api, user: user);
    } else {
      destination = S4MyClassesScreen(
        api: api,
        studentIndex: user.indexNumber,
        user: user,
      );
    }
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 220),
        pageBuilder: (_, __, ___) => destination,
        transitionsBuilder: (_, anim, __, child) =>
            FadeTransition(opacity: anim, child: child),
      ),
    );
  }

  void _goToOnboarding() {
    if (!mounted || _navigated) return;
    _navigated = true;
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: Duration.zero,
        reverseTransitionDuration: Duration.zero,
        pageBuilder: (_, __, ___) => const OnboardingScreen(),
      ),
    );
  }

  @override
  void dispose() {
    _launchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1D4ED8),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final w = constraints.maxWidth;
          final h = constraints.maxHeight;

          final bgChild = RepaintBoundary(
            child: Image.asset(
              'assets/images/splash_animated_bg.jpg',
              fit: BoxFit.cover,
              width: w,
              height: h,
              filterQuality: FilterQuality.medium,
            ),
          );

          final logoChild = RepaintBoundary(
            child: Image.asset(
              'assets/images/rollcallgo_logo.png',
              fit: BoxFit.contain,
              opacity: _logoOpacity,
              filterQuality: FilterQuality.medium,
            ),
          );

          return AnimatedBuilder(
            animation: _launchController,
            builder: (context, _) {
              final t = _launchController.value;
              final bgOffsetX = _bgSlideX.value * w;
              final logoOffsetX = (_logoSlideInX.value + _logoSlideOutX.value) * w;
              final logoBreathScale = 1.0 + math.sin(t * math.pi) * 0.025;
              final exitAlpha = _exitToWhite.value.clamp(0.0, 1.0);

              return ColoredBox(
                color: const Color(0xFF081140),
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    // 1. Animated blue wave + icon pattern background gliding left-to-right
                    Transform.translate(
                      offset: Offset(bgOffsetX, 0),
                      child: Transform.scale(
                        scale: 1.14,
                        child: bgChild,
                      ),
                    ),

                    // 2. ROLLCALLGO emblem & wordmark animating left-to-right in sync
                    Transform.translate(
                      offset: Offset(logoOffsetX, 0),
                      child: Transform.scale(
                        scale: logoBreathScale,
                        child: ClipRect(
                          clipper: _HorizontalRevealClipper(
                            _logoRevealWidth.value.clamp(0.0, 1.0),
                          ),
                          child: logoChild,
                        ),
                      ),
                    ),

                    // 3. Seamless fade to Deep Navy matching OnboardingScreen
                    if (exitAlpha > 0)
                      IgnorePointer(
                        child: ColoredBox(
                          color: const Color(0xFF081140).withValues(alpha: exitAlpha),
                        ),
                      ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class _HorizontalRevealClipper extends CustomClipper<Rect> {
  final double progress;
  _HorizontalRevealClipper(this.progress);

  @override
  Rect getClip(Size size) {
    return Rect.fromLTWH(0, 0, size.width * progress, size.height);
  }

  @override
  bool shouldReclip(_HorizontalRevealClipper oldClipper) =>
      oldClipper.progress != progress;
}
