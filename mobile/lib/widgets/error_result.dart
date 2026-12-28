import 'dart:async';

import 'package:flutter/material.dart';
import '../theme/app_design.dart';

enum AppPopupType { error, success, warning, info }

class AppErrorState extends StatelessWidget {
  final String message;
  final VoidCallback onAction;
  final String title;
  final String actionLabel;

  const AppErrorState({
    super.key,
    required this.message,
    required this.onAction,
    this.title = 'Something went wrong',
    this.actionLabel = 'Got it',
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: kCardShadow,
      ),
      child: _PopupContent(
        type: AppPopupType.error,
        title: title,
        message: message,
        actionLabel: actionLabel,
        onAction: onAction,
      ),
    );
  }
}

class _PopupPalette {
  final Color accent;
  final Color halo;
  final IconData icon;

  const _PopupPalette({
    required this.accent,
    required this.halo,
    required this.icon,
  });

  factory _PopupPalette.fromType(AppPopupType type) {
    switch (type) {
      case AppPopupType.success:
        return const _PopupPalette(
          accent: Color(0xFF059669),
          halo: Color(0xFFECFDF5),
          icon: Icons.check_rounded,
        );
      case AppPopupType.warning:
        return const _PopupPalette(
          accent: kAppRollcallOrange,
          halo: Color(0xFFFEF3C7),
          icon: Icons.warning_amber_rounded,
        );
      case AppPopupType.info:
        return const _PopupPalette(
          accent: kAppRoyalBlue,
          halo: Color(0xFFEFF6FF),
          icon: Icons.info_outline_rounded,
        );
      case AppPopupType.error:
        return const _PopupPalette(
          accent: Color(0xFFDC2626),
          halo: Color(0xFFFEE2E2),
          icon: Icons.close_rounded,
        );
    }
  }
}

class _PopupContent extends StatelessWidget {
  final AppPopupType type;
  final String title;
  final String message;
  final String actionLabel;
  final VoidCallback onAction;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;
  final bool destructiveAction;

  const _PopupContent({
    required this.type,
    required this.title,
    required this.message,
    required this.actionLabel,
    required this.onAction,
    this.secondaryLabel,
    this.onSecondary,
    this.destructiveAction = false,
  });

  @override
  Widget build(BuildContext context) {
    final palette = _PopupPalette.fromType(type);
    final primaryBg =
        destructiveAction ? const Color(0xFFDC2626) : kAppDeepNavy;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 72,
          height: 72,
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: palette.halo,
          ),
          child: Container(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: palette.accent,
              boxShadow: [
                BoxShadow(
                  color: palette.accent.withValues(alpha: 0.24),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: Icon(palette.icon, color: Colors.white, size: 32),
          ),
        ),
        const SizedBox(height: 18),
        Text(
          title,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w800,
            color: kAppDeepNavy,
            letterSpacing: -0.4,
            height: 1.2,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          message,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 13.5,
            color: kAppTextMuted,
            height: 1.5,
          ),
        ),
        const SizedBox(height: 22),
        if (secondaryLabel != null)
          Row(
            children: [
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: OutlinedButton(
                    onPressed: onSecondary,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: kAppDeepNavy,
                      backgroundColor: const Color(0xFFF8FAFC),
                      side: const BorderSide(color: Color(0xFFE2E8F0)),
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(24),
                      ),
                    ),
                    child: Text(
                      secondaryLabel!,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: SizedBox(
                  height: 48,
                  child: ElevatedButton(
                    onPressed: onAction,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: primaryBg,
                      foregroundColor: Colors.white,
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(24),
                      ),
                    ),
                    child: Text(
                      actionLabel,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          )
        else
          SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton(
              onPressed: onAction,
              style: ElevatedButton.styleFrom(
                backgroundColor: primaryBg,
                foregroundColor: Colors.white,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(25),
                ),
              ),
              child: Text(
                actionLabel,
                style: const TextStyle(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Smooth GPU-friendly centered popup dialog with a decoupled barrier fade
/// and crisp spring-curved card entrance (no expensive animated BackdropFilter).
Future<void> showAppPopup(
  BuildContext context, {
  required String message,
  String title = 'Notice',
  String actionLabel = 'Got it',
  AppPopupType type = AppPopupType.info,
  bool barrierDismissible = true,
  VoidCallback? onAction,
  String? secondaryLabel,
  VoidCallback? onSecondary,
  bool destructiveAction = false,
}) {
  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: barrierDismissible,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: const Color(0x8A081140),
    transitionDuration: const Duration(milliseconds: 240),
    pageBuilder: (dialogContext, animation, secondaryAnimation) {
      return Center(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 400),
              child: Material(
                color: Colors.white,
                elevation: 0,
                borderRadius: BorderRadius.circular(28),
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(22, 24, 22, 20),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(28),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                    boxShadow: [
                      BoxShadow(
                        color: kAppDeepNavy.withValues(alpha: 0.18),
                        blurRadius: 32,
                        offset: const Offset(0, 14),
                      ),
                    ],
                  ),
                  child: _PopupContent(
                    type: type,
                    title: title,
                    message: message,
                    actionLabel: actionLabel,
                    destructiveAction: destructiveAction,
                    onAction: () {
                      Navigator.of(dialogContext).pop();
                      onAction?.call();
                    },
                    secondaryLabel: secondaryLabel,
                    onSecondary: secondaryLabel == null
                        ? null
                        : () {
                            Navigator.of(dialogContext).pop();
                            onSecondary?.call();
                          },
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    },
    transitionBuilder: (context, animation, secondaryAnimation, child) {
      final curve = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      );
      return FadeTransition(
        opacity: curve,
        child: ScaleTransition(
          scale: Tween<double>(begin: 0.92, end: 1.0).animate(curve),
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0, 0.03),
              end: Offset.zero,
            ).animate(curve),
            child: child,
          ),
        ),
      );
    },
  );
}

Future<void> showAppErrorDialog(
  BuildContext context, {
  required String message,
  String title = 'Something went wrong',
  String actionLabel = 'Got it',
  bool barrierDismissible = true,
  VoidCallback? onAction,
  String? secondaryLabel,
  VoidCallback? onSecondary,
}) {
  return showAppPopup(
    context,
    title: title,
    message: message,
    actionLabel: actionLabel,
    type: AppPopupType.error,
    barrierDismissible: barrierDismissible,
    onAction: onAction,
    secondaryLabel: secondaryLabel,
    onSecondary: onSecondary,
  );
}

Future<bool> showAppConfirmPopup(
  BuildContext context, {
  required String title,
  required String message,
  required String confirmLabel,
  String cancelLabel = 'Cancel',
  AppPopupType type = AppPopupType.warning,
}) async {
  bool confirmed = false;
  await showAppPopup(
    context,
    title: title,
    message: message,
    actionLabel: confirmLabel,
    type: type,
    secondaryLabel: cancelLabel,
    destructiveAction: type == AppPopupType.error,
    onAction: () => confirmed = true,
  );
  return confirmed;
}

class _ToastController {
  static OverlayEntry? _activeEntry;
  static VoidCallback? _activeDismiss;

  static void dismissImmediate() {
    _activeDismiss = null;
    _activeEntry?.remove();
    _activeEntry = null;
  }

  static void show(
    BuildContext context, {
    required String message,
    String? title,
    required AppPopupType type,
    Duration duration = const Duration(milliseconds: 3400),
  }) {
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return;

    dismissImmediate();

    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (_) => _AppToastBanner(
        title: title,
        message: message,
        type: type,
        duration: duration,
        onBindDismiss: (fn) => _activeDismiss = fn,
        onDismissed: () {
          if (_activeEntry == entry) {
            entry.remove();
            _activeEntry = null;
            _activeDismiss = null;
          }
        },
      ),
    );

    _activeEntry = entry;
    overlay.insert(entry);
  }
}

void dismissAppToast() => _ToastController._activeDismiss?.call();

/// Smooth top-floating ROLLCALLGO toast rendered directly in the root Overlay
/// so it glides smoothly without SnackBar height clipping or bottom-nav collisions.
void showAppToast(
  BuildContext context, {
  required String message,
  String? title,
  AppPopupType type = AppPopupType.info,
  Duration duration = const Duration(milliseconds: 3400),
}) {
  _ToastController.show(
    context,
    message: message,
    title: title,
    type: type,
    duration: duration,
  );
}

class _AppToastBanner extends StatefulWidget {
  final String? title;
  final String message;
  final AppPopupType type;
  final Duration duration;
  final ValueChanged<VoidCallback> onBindDismiss;
  final VoidCallback onDismissed;

  const _AppToastBanner({
    required this.title,
    required this.message,
    required this.type,
    required this.duration,
    required this.onBindDismiss,
    required this.onDismissed,
  });

  @override
  State<_AppToastBanner> createState() => _AppToastBannerState();
}

class _AppToastBannerState extends State<_AppToastBanner>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;
  late final Animation<double> _scale;
  Timer? _autoDismissTimer;
  double _dragOffsetY = 0.0;
  bool _isDismissing = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 300),
      reverseDuration: const Duration(milliseconds: 210),
    );
    final enterCurve = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    _fade = enterCurve;
    _slide = Tween<Offset>(
      begin: const Offset(0, -0.35),
      end: Offset.zero,
    ).animate(enterCurve);
    _scale = Tween<double>(begin: 0.95, end: 1.0).animate(enterCurve);

    widget.onBindDismiss(_dismiss);
    _controller.forward();
    _autoDismissTimer = Timer(widget.duration, _dismiss);
  }

  Future<void> _dismiss() async {
    if (_isDismissing || !mounted) return;
    _isDismissing = true;
    _autoDismissTimer?.cancel();
    await _controller.reverse();
    if (mounted) widget.onDismissed();
  }

  @override
  void dispose() {
    _autoDismissTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Color accent;
    final IconData icon;
    switch (widget.type) {
      case AppPopupType.success:
        accent = const Color(0xFF10B981);
        icon = Icons.check_circle_rounded;
        break;
      case AppPopupType.warning:
        accent = kAppRollcallOrange;
        icon = Icons.warning_amber_rounded;
        break;
      case AppPopupType.error:
        accent = const Color(0xFFEF4444);
        icon = Icons.error_rounded;
        break;
      case AppPopupType.info:
        accent = kAppRoyalBlue;
        icon = Icons.notifications_active_rounded;
        break;
    }

    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: GestureDetector(
                onVerticalDragUpdate: (details) {
                  if (details.delta.dy < 0 || _dragOffsetY < 0) {
                    setState(() {
                      _dragOffsetY = (_dragOffsetY + details.delta.dy)
                          .clamp(-80.0, 0.0);
                    });
                  }
                },
                onVerticalDragEnd: (details) {
                  if (_dragOffsetY < -20 ||
                      (details.primaryVelocity ?? 0) < -250) {
                    _dismiss();
                  } else {
                    setState(() => _dragOffsetY = 0.0);
                  }
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 140),
                  transform: Matrix4.translationValues(0, _dragOffsetY, 0),
                  child: FadeTransition(
                    opacity: _fade,
                    child: SlideTransition(
                      position: _slide,
                      child: ScaleTransition(
                        scale: _scale,
                        child: Material(
                          color: Colors.transparent,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 14,
                              vertical: 12,
                            ),
                            decoration: BoxDecoration(
                              color: kAppDeepNavy,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: accent.withValues(alpha: 0.35),
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: kAppDeepNavy.withValues(alpha: 0.24),
                                  blurRadius: 22,
                                  offset: const Offset(0, 10),
                                ),
                              ],
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 36,
                                  height: 36,
                                  decoration: BoxDecoration(
                                    color: accent.withValues(alpha: 0.18),
                                    borderRadius: BorderRadius.circular(11),
                                  ),
                                  child: Icon(icon, color: accent, size: 20),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      if (widget.title != null &&
                                          widget.title!.isNotEmpty) ...[
                                        Text(
                                          widget.title!,
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontSize: 13,
                                            fontWeight: FontWeight.w700,
                                            letterSpacing: -0.1,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                      ],
                                      Text(
                                        widget.message,
                                        style: TextStyle(
                                          color: Colors.white
                                              .withValues(alpha: 0.90),
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w500,
                                          height: 1.35,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                GestureDetector(
                                  onTap: _dismiss,
                                  behavior: HitTestBehavior.opaque,
                                  child: Padding(
                                    padding: const EdgeInsets.all(6),
                                    child: Icon(
                                      Icons.close_rounded,
                                      size: 17,
                                      color:
                                          Colors.white.withValues(alpha: 0.65),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
