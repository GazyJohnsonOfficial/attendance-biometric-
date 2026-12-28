import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'onboarding_screen.dart';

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

  bool _navigated = false;
  bool _precached = false;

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
      TweenSequenceItem(tween: ConstantTween<double>(1.0), weight: 74),
      TweenSequenceItem(
        tween: Tween<double>(begin: 1.0, end: 0.0)
            .chain(CurveTween(curve: Curves.easeOut)),
        weight: 22,
      ),
      TweenSequenceItem(tween: ConstantTween<double>(0.0), weight: 4),
    ]).animate(_launchController);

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
  }

  void _goToOnboarding() {
    if (!mounted || _navigated) return;
    _navigated = true;
    Navigator.of(context).pushReplacement(
      PageRouteBuilder(
        transitionDuration: const Duration(milliseconds: 300),
        reverseTransitionDuration: Duration.zero,
        pageBuilder: (_, __, ___) => const OnboardingScreen(),
        transitionsBuilder: (_, animation, __, child) => FadeTransition(
          opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
          child: child,
        ),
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
              gaplessPlayback: true,
              filterQuality: FilterQuality.medium,
            ),
          );

          final logoChild = RepaintBoundary(
            child: Image.asset(
              'assets/images/rollcallgo_logo.png',
              fit: BoxFit.contain,
              gaplessPlayback: true,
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

              return DecoratedBox(
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [
                      Color(0xFF2563EB),
                      Color(0xFF1D4ED8),
                      Color(0xFF0A1D6B),
                    ],
                  ),
                ),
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
