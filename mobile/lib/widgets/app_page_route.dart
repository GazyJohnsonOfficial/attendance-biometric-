import 'package:flutter/material.dart';

/// Unified, zero-glitch page transition builder applied across Android, iOS, and Web
/// via `ThemeData.pageTransitionsTheme`, ensuring smooth glide + fade movements on
/// every pushed and popped route.
class SmoothPageTransitionsBuilder extends PageTransitionsBuilder {
  const SmoothPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (route.isFirst && animation.status == AnimationStatus.completed) {
      return child;
    }

    final primaryFade = CurvedAnimation(
      parent: animation,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    final primarySlide = Tween<Offset>(
      begin: const Offset(0.055, 0.0),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      ),
    );
    final outgoingSlide = Tween<Offset>(
      begin: Offset.zero,
      end: const Offset(-0.02, 0.0),
    ).animate(
      CurvedAnimation(
        parent: secondaryAnimation,
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      ),
    );

    return SlideTransition(
      position: outgoingSlide,
      child: FadeTransition(
        opacity: primaryFade,
        child: SlideTransition(
          position: primarySlide,
          child: child,
        ),
      ),
    );
  }
}

/// Custom route with consistent 300ms forward / 250ms reverse timing.
class AppPageRoute<T> extends PageRouteBuilder<T> {
  final WidgetBuilder builder;

  AppPageRoute({
    required this.builder,
    super.settings,
    super.fullscreenDialog,
  }) : super(
          transitionDuration: const Duration(milliseconds: 300),
          reverseTransitionDuration: const Duration(milliseconds: 250),
          pageBuilder: (context, _, __) => builder(context),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return const SmoothPageTransitionsBuilder().buildTransitions(
              ModalRoute.of(context) as PageRoute<T>,
              context,
              animation,
              secondaryAnimation,
              child,
            );
          },
        );
}

/// Smoothly reveals loaded page content or tab views with fade + subtle vertical
/// glide so transitioning from skeleton preloaders to real UI never snaps.
class SmoothContentReveal extends StatelessWidget {
  final Widget child;
  final Duration duration;

  const SmoothContentReveal({
    super.key,
    required this.child,
    this.duration = const Duration(milliseconds: 280),
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: duration,
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      layoutBuilder: (currentChild, previousChildren) {
        return Stack(
          fit: StackFit.passthrough,
          alignment: Alignment.topCenter,
          children: [
            ...previousChildren,
            if (currentChild != null) currentChild,
          ],
        );
      },
      transitionBuilder: (child, animation) {
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0.0, 0.014),
              end: Offset.zero,
            ).animate(
              CurvedAnimation(
                parent: animation,
                curve: Curves.easeOutCubic,
              ),
            ),
            child: child,
          ),
        );
      },
      child: child,
    );
  }
}
