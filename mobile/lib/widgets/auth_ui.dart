import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme/app_design.dart';

// Authentication Design Tokens: Unified ROLLCALLGO Palette
const Color kAuthBlack = kAppDeepNavy;
const Color kAuthBg = Colors.white;
const Color kAuthCardWhite = Colors.white;
const Color kAuthFieldBg = Color(0xFFF3F6FB);
const Color kAuthBorder = Color(0xFFE2E8F0);
const Color kAuthTextDark = kAppTextDark;
const Color kAuthTextMuted = kAppTextMuted;
const Color kAuthFocusBlue = kAppRoyalBlue;
const Color kAuthFocusLavender = Color(0xFF60A5FA);

const List<BoxShadow> kAuthCardShadow = [
  BoxShadow(
    color: Color(0x0B081140),
    blurRadius: 24,
    offset: Offset(0, 8),
  ),
];

const List<BoxShadow> kAuthButtonShadow = [
  BoxShadow(
    color: Color(0x12081140),
    blurRadius: 12,
    offset: Offset(0, 4),
  ),
];

Future<void> showAuthFaqModal(
  BuildContext context, {
  bool isRegister = false,
}) {
  final items = isRegister
      ? const [
          (
            icon: Icons.badge_outlined,
            accent: kAppRoyalBlue,
            bg: Color(0xFFEFF6FF),
            title: 'Official student details',
            body:
                'Use your index number, department, phone, and university email to receive your 6-digit code.',
          ),
          (
            icon: Icons.phonelink_lock_rounded,
            accent: kAppRollcallOrange,
            bg: Color(0xFFFEF3C7),
            title: 'One account, one phone',
            body:
                'Your account binds securely to this device key so nobody else can check in for you.',
          ),
          (
            icon: Icons.face_retouching_natural,
            accent: Color(0xFF059669),
            bg: Color(0xFFECFDF5),
            title: 'Portrait & Act 843 consent',
            body:
                'Capture your portrait after verification so your course lecturers can confirm identity.',
          ),
        ]
      : const [
          (
            icon: Icons.badge_outlined,
            accent: kAppRoyalBlue,
            bg: Color(0xFFEFF6FF),
            title: 'Student index number only',
            body:
                'Sign in with your student index number and password. Email and third-party logins are disabled for security.',
          ),
          (
            icon: Icons.phonelink_lock_rounded,
            accent: kAppRollcallOrange,
            bg: Color(0xFFFEF3C7),
            title: 'Bound to your phone',
            body:
                'A private hardware key ties check-ins strictly to your registered student device.',
          ),
          (
            icon: Icons.lock_reset_rounded,
            accent: Color(0xFF059669),
            bg: Color(0xFFECFDF5),
            title: 'Password or device change?',
            body:
                'Use Forgot password? below, or request a new phone approval from your Profile tab.',
          ),
        ];

  return showGeneralDialog<void>(
    context: context,
    barrierDismissible: true,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: const Color(0x88081140),
    transitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (ctx, _, __) => Align(
      alignment: Alignment.bottomCenter,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: Material(
          color: Colors.white,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
          clipBehavior: Clip.antiAlias,
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(22, 12, 22, 20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: const Color(0xFFCBD5E1),
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: const BoxDecoration(
                            color: Color(0xFFEFF6FF),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(
                            Icons.help_outline_rounded,
                            color: kAppRoyalBlue,
                            size: 21,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                isRegister
                                    ? 'Registration Guide'
                                    : 'Sign-In Guide',
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                  color: kAppDeepNavy,
                                  letterSpacing: -0.3,
                                ),
                              ),
                              const SizedBox(height: 2),
                              const Text(
                                'Student access & security overview',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: kAuthTextMuted,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Material(
                          color: const Color(0xFFF1F5F9),
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: () => Navigator.pop(ctx),
                            child: const SizedBox(
                              width: 34,
                              height: 34,
                              child: Icon(
                                Icons.close_rounded,
                                size: 18,
                                color: kAppDeepNavy,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    ...List.generate(items.length, (i) {
                      final item = items[i];
                      final isLast = i == items.length - 1;
                      return Column(
                        children: [
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Container(
                                  width: 38,
                                  height: 38,
                                  decoration: BoxDecoration(
                                    color: item.bg,
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    item.icon,
                                    color: item.accent,
                                    size: 18,
                                  ),
                                ),
                                const SizedBox(width: 13),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        item.title,
                                        style: const TextStyle(
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w700,
                                          color: kAppDeepNavy,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        item.body,
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          color: kAuthTextMuted,
                                          height: 1.4,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (!isLast)
                            const Divider(
                              height: 1,
                              thickness: 1,
                              color: Color(0xFFF1F5F9),
                            ),
                        ],
                      );
                    }),
                    const SizedBox(height: 14),
                    SizedBox(
                      height: 50,
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kAppDeepNavy,
                          foregroundColor: Colors.white,
                          elevation: 0,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(25),
                          ),
                          textStyle: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        child: const Text('Got it'),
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
    transitionBuilder: (context, animation, secondaryAnimation, child) {
      final curve = CurvedAnimation(
        parent: animation,
        curve: Curves.easeOutCubic,
        reverseCurve: Curves.easeInCubic,
      );
      return FadeTransition(
        opacity: curve,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 0.16),
            end: Offset.zero,
          ).animate(curve),
          child: child,
        ),
      );
    },
  );
}

/// Clean full-viewport authentication scaffold with a subtle layered blue
/// top wave wash over pure white—ensuring legible status bar, clean logo
/// presentation (zero sticker badge), and proportional vertical balance.
class AuthWaveScaffold extends StatelessWidget {
  final Widget topBar;
  final Widget bodyContent;
  final Widget? footerContent;
  final bool distributeVertically;

  const AuthWaveScaffold({
    super.key,
    required this.topBar,
    required this.bodyContent,
    this.footerContent,
    this.distributeVertically = false,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // Soft airy top sky tint fading seamlessly into white before logo
          const Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 200,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  stops: [0.0, 0.45, 1.0],
                  colors: [
                    Color(0xFFEAF2FF),
                    Color(0xFFF6F9FF),
                    Colors.white,
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final availableBodyHeight =
                    (constraints.maxHeight - 8 - 20 - 46)
                        .clamp(0.0, double.infinity);
                return SingleChildScrollView(
                  physics: const ClampingScrollPhysics(),
                  child: Align(
                    alignment: Alignment.topCenter,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: 460,
                        minHeight: constraints.maxHeight,
                      ),
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(22, 8, 22, 20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            topBar,
                            if (distributeVertically)
                              ConstrainedBox(
                                constraints: BoxConstraints(
                                  minHeight: availableBodyHeight,
                                ),
                                child: Center(child: bodyContent),
                              )
                            else ...[
                              const SizedBox(height: 18),
                              bodyContent,
                              if (footerContent != null) ...[
                                const SizedBox(height: 24),
                                footerContent!,
                              ],
                            ],
                          ],
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class AuthTopBar extends StatelessWidget {
  final VoidCallback? onBack;
  final String? title;
  final String? badgeLabel;
  final VoidCallback? onHelp;

  const AuthTopBar({
    super.key,
    this.onBack,
    this.title,
    this.badgeLabel,
    this.onHelp,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        AuthBackButton(onTap: onBack),
        if (title != null)
          Text(
            title!,
            style: const TextStyle(
              fontSize: 15.5,
              fontWeight: FontWeight.w700,
              color: kAppDeepNavy,
              letterSpacing: -0.2,
            ),
          )
        else if (badgeLabel != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: kAuthBorder),
            ),
            child: Text(
              badgeLabel!,
              style: const TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w700,
                color: kAppDeepNavy,
                letterSpacing: 0.2,
              ),
            ),
          )
        else
          const SizedBox(width: 42),
        if (onHelp != null)
          Material(
            color: Colors.white,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: onHelp,
              child: Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: kAuthBorder),
                  boxShadow: kAuthButtonShadow,
                ),
                child: const Icon(
                  Icons.help_outline_rounded,
                  color: kAppDeepNavy,
                  size: 20,
                ),
              ),
            ),
          )
        else
          const SizedBox(width: 42),
      ],
    );
  }
}

class AuthBackButton extends StatelessWidget {
  final VoidCallback? onTap;
  const AuthBackButton({super.key, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.white,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap ?? () => Navigator.of(context).maybePop(),
        child: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: kAuthBorder),
            boxShadow: kAuthButtonShadow,
          ),
          child: const Icon(
            Icons.arrow_back_rounded,
            color: kAppDeepNavy,
            size: 20,
          ),
        ),
      ),
    );
  }
}

class AuthHeader extends StatelessWidget {
  final IconData? icon;
  final String title;
  final String subtitle;

  const AuthHeader({
    super.key,
    this.icon,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          title,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 27,
            fontWeight: FontWeight.w800,
            color: kAppDeepNavy,
            letterSpacing: -0.7,
            height: 1.15,
          ),
        ),
        const SizedBox(height: 6),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Text(
            subtitle,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 13.5,
              color: kAuthTextMuted,
              height: 1.45,
            ),
          ),
        ),
      ],
    );
  }
}

class AuthStepBar extends StatelessWidget {
  final int currentStep; // 1-based
  final List<String> labels;

  const AuthStepBar({
    super.key,
    required this.currentStep,
    required this.labels,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: kAuthBorder),
      ),
      child: Row(
        children: List.generate(labels.length, (index) {
          final stepNum = index + 1;
          final isActive = stepNum == currentStep;
          final isDone = stepNum < currentStep;
          return Expanded(
            child: Padding(
              padding: EdgeInsets.only(right: index < labels.length - 1 ? 8 : 0),
              child: Column(
                children: [
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    height: 4.5,
                    decoration: BoxDecoration(
                      color: isActive
                          ? kAppRoyalBlue
                          : isDone
                              ? kAppDeepNavy
                              : const Color(0xFFE2E8F0),
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (isDone)
                        const Padding(
                          padding: EdgeInsets.only(right: 4),
                          child: Icon(
                            Icons.check_circle_rounded,
                            size: 12,
                            color: kAppDeepNavy,
                          ),
                        ),
                      Flexible(
                        child: Text(
                          isDone ? labels[index] : '$stepNum. ${labels[index]}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: isActive || isDone
                                ? FontWeight.w700
                                : FontWeight.w500,
                            color: isActive
                                ? kAppRoyalBlue
                                : isDone
                                    ? kAppDeepNavy
                                    : kAuthTextMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
      ),
    );
  }
}

/// Interactive 6-digit segmented OTP/PIN input synced to a TextEditingController.
class AuthOtpInput extends StatefulWidget {
  final TextEditingController controller;
  final ValueChanged<String>? onCompleted;

  const AuthOtpInput({
    super.key,
    required this.controller,
    this.onCompleted,
  });

  @override
  State<AuthOtpInput> createState() => _AuthOtpInputState();
}

class _AuthOtpInputState extends State<AuthOtpInput> {
  final FocusNode _focusNode = FocusNode();

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onTextChanged);
    _focusNode.addListener(() {
      if (mounted) setState(() {});
    });
  }

  void _onTextChanged() {
    if (!mounted) return;
    setState(() {});
    if (widget.controller.text.length == 6) {
      widget.onCompleted?.call(widget.controller.text);
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onTextChanged);
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final code = widget.controller.text;
    final hasFocus = _focusNode.hasFocus;

    return GestureDetector(
      onTap: () => _focusNode.requestFocus(),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Opacity(
            opacity: 0.0,
            child: SizedBox(
              height: 54,
              child: TextField(
                focusNode: _focusNode,
                controller: widget.controller,
                keyboardType: TextInputType.number,
                maxLength: 6,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: const InputDecoration(
                  counterText: '',
                  border: InputBorder.none,
                ),
              ),
            ),
          ),
          Row(
            children: List.generate(6, (index) {
              final hasChar = index < code.length;
              final isCurrent = hasFocus &&
                  (index == code.length || (code.length == 6 && index == 5));
              return Expanded(
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  height: 52,
                  margin: EdgeInsets.only(right: index < 5 ? 8 : 0),
                  decoration: BoxDecoration(
                    color: isCurrent
                        ? Colors.white
                        : hasChar
                            ? const Color(0xFFEFF6FF)
                            : kAuthFieldBg,
                    borderRadius: BorderRadius.circular(15),
                    border: Border.all(
                      color: isCurrent
                          ? kAppRoyalBlue
                          : hasChar
                              ? kAppRoyalBlue.withValues(alpha: 0.55)
                              : kAuthBorder,
                      width: isCurrent ? 1.8 : 1.1,
                    ),
                    boxShadow: isCurrent
                        ? [
                            BoxShadow(
                              color: kAppRoyalBlue.withValues(alpha: 0.14),
                              blurRadius: 10,
                              offset: const Offset(0, 3),
                            ),
                          ]
                        : null,
                  ),
                  child: Center(
                    child: Text(
                      hasChar ? code[index] : '',
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: kAppDeepNavy,
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
        ],
      ),
    );
  }
}

class AuthLabeledField extends StatelessWidget {
  final String label;
  final TextEditingController controller;
  final String hintText;
  final IconData prefixIcon;
  final bool obscureText;
  final Widget? suffixIcon;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;
  final bool enabled;

  const AuthLabeledField({
    super.key,
    required this.label,
    required this.controller,
    required this.hintText,
    required this.prefixIcon,
    this.obscureText = false,
    this.suffixIcon,
    this.keyboardType,
    this.textInputAction,
    this.onSubmitted,
    this.onChanged,
    this.enabled = true,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 7),
          child: Text(
            label,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: kAppDeepNavy,
            ),
          ),
        ),
        AuthPillField(
          controller: controller,
          hintText: hintText,
          prefixIcon: prefixIcon,
          obscureText: obscureText,
          suffixIcon: suffixIcon,
          keyboardType: keyboardType,
          textInputAction: textInputAction,
          onSubmitted: onSubmitted,
          onChanged: onChanged,
          enabled: enabled,
        ),
      ],
    );
  }
}

class AuthPillField extends StatefulWidget {
  final TextEditingController controller;
  final String hintText;
  final IconData prefixIcon;
  final bool obscureText;
  final Widget? suffixIcon;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final ValueChanged<String>? onSubmitted;
  final ValueChanged<String>? onChanged;
  final bool enabled;

  const AuthPillField({
    super.key,
    required this.controller,
    required this.hintText,
    required this.prefixIcon,
    this.obscureText = false,
    this.suffixIcon,
    this.keyboardType,
    this.textInputAction,
    this.onSubmitted,
    this.onChanged,
    this.enabled = true,
  });

  @override
  State<AuthPillField> createState() => _AuthPillFieldState();
}

class _AuthPillFieldState extends State<AuthPillField> {
  final FocusNode _focusNode = FocusNode();
  bool _hasFocus = false;

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(() {
      if (mounted) setState(() => _hasFocus = _focusNode.hasFocus);
    });
  }

  @override
  void dispose() {
    _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      curve: Curves.easeOut,
      decoration: BoxDecoration(
        color: _hasFocus ? Colors.white : kAuthFieldBg,
        borderRadius: BorderRadius.circular(28),
        border: Border.all(
          color: _hasFocus ? kAppRoyalBlue : kAuthBorder,
          width: _hasFocus ? 1.6 : 1.1,
        ),
        boxShadow: _hasFocus
            ? [
                BoxShadow(
                  color: kAppRoyalBlue.withValues(alpha: 0.12),
                  blurRadius: 12,
                  offset: const Offset(0, 4),
                ),
              ]
            : null,
      ),
      child: TextField(
        focusNode: _focusNode,
        controller: widget.controller,
        obscureText: widget.obscureText,
        keyboardType: widget.keyboardType,
        textInputAction: widget.textInputAction,
        onSubmitted: widget.onSubmitted,
        onChanged: widget.onChanged,
        enabled: widget.enabled,
        style: const TextStyle(
          fontSize: 14.5,
          color: kAuthTextDark,
          fontWeight: FontWeight.w500,
        ),
        decoration: InputDecoration(
          hintText: widget.hintText,
          hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 14),
          prefixIcon: Padding(
            padding: const EdgeInsets.only(left: 18, right: 10),
            child: Icon(
              widget.prefixIcon,
              color: _hasFocus ? kAppRoyalBlue : kAuthTextMuted,
              size: 19,
            ),
          ),
          prefixIconConstraints:
              const BoxConstraints(minWidth: 46, minHeight: 20),
          suffixIcon: widget.suffixIcon != null
              ? Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: widget.suffixIcon,
                )
              : null,
          filled: false,
          contentPadding:
              const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
          border: InputBorder.none,
          enabledBorder: InputBorder.none,
          focusedBorder: InputBorder.none,
          disabledBorder: InputBorder.none,
        ),
      ),
    );
  }
}

class AuthPasswordStrengthBar extends StatelessWidget {
  final String password;
  const AuthPasswordStrengthBar({super.key, required this.password});

  int get _score {
    if (password.isEmpty) return 0;
    int s = 1;
    if (password.length >= 8) s++;
    if (RegExp(r'[A-Z]').hasMatch(password) &&
        RegExp(r'[0-9]').hasMatch(password)) {
      s++;
    }
    if (password.length >= 10 && RegExp(r'[^A-Za-z0-9]').hasMatch(password)) {
      s++;
    }
    return s.clamp(0, 4);
  }

  String get _label {
    switch (_score) {
      case 1:
        return 'Weak';
      case 2:
        return 'Fair';
      case 3:
        return 'Good';
      case 4:
        return 'Strong';
      default:
        return '';
    }
  }

  Color get _labelColor {
    switch (_score) {
      case 1:
        return const Color(0xFFDC2626);
      case 2:
        return kAppRollcallOrange;
      case 3:
        return kAppRoyalBlue;
      case 4:
        return const Color(0xFF059669);
      default:
        return kAuthTextMuted;
    }
  }

  @override
  Widget build(BuildContext context) {
    final score = _score;
    const barColors = [
      Color(0xFFEF4444),
      kAppRollcallOrange,
      kAppRoyalBlue,
      Color(0xFF10B981),
    ];

    return Row(
      children: [
        Expanded(
          child: Row(
            children: List.generate(4, (i) {
              final active = i < score;
              return Expanded(
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  height: 4.5,
                  margin: EdgeInsets.only(right: i < 3 ? 6 : 0),
                  decoration: BoxDecoration(
                    color: active ? barColors[i] : const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              );
            }),
          ),
        ),
        if (score > 0) ...[
          const SizedBox(width: 10),
          Text(
            _label,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w700,
              color: _labelColor,
            ),
          ),
        ],
      ],
    );
  }
}

class AuthDepartmentPicker extends StatelessWidget {
  final List<String> departments;
  final String? selectedDepartment;
  final ValueChanged<String> onChanged;

  const AuthDepartmentPicker({
    super.key,
    required this.departments,
    required this.selectedDepartment,
    required this.onChanged,
  });

  Future<void> _showDepartmentOptions(BuildContext context) async {
    final selected = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) {
        final maxHeight = MediaQuery.sizeOf(sheetContext).height * 0.72;
        return SafeArea(
          top: false,
          child: Container(
            constraints: BoxConstraints(maxHeight: maxHeight),
            decoration: const BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 12),
                Container(
                  width: 38,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFCBD5E1),
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 18, 14, 14),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Choose department',
                              style: TextStyle(
                                color: kAppDeepNavy,
                                fontSize: 19,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            SizedBox(height: 3),
                            Text(
                              'Your classes will match this selection.',
                              style: TextStyle(
                                color: kAuthTextMuted,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        tooltip: 'Close',
                        onPressed: () => Navigator.pop(sheetContext),
                        icon: const Icon(Icons.close_rounded),
                      ),
                    ],
                  ),
                ),
                Flexible(
                  child: ListView.separated(
                    shrinkWrap: true,
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
                    itemCount: departments.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final department = departments[index];
                      final isSelected = department == selectedDepartment;
                      return Material(
                        color: isSelected
                            ? const Color(0xFFEFF6FF)
                            : Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(16),
                          onTap: () => Navigator.pop(sheetContext, department),
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 56),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(
                                color: isSelected ? kAppRoyalBlue : kAuthBorder,
                                width: isSelected ? 1.5 : 1,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  Icons.account_balance_outlined,
                                  size: 20,
                                  color: isSelected
                                      ? kAppRoyalBlue
                                      : kAuthTextMuted,
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Text(
                                    department,
                                    style: TextStyle(
                                      color: kAuthTextDark,
                                      fontSize: 14.5,
                                      fontWeight: isSelected
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                    ),
                                  ),
                                ),
                                if (isSelected)
                                  const Icon(
                                    Icons.check_circle_rounded,
                                    color: kAppRoyalBlue,
                                    size: 20,
                                  ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
    if (selected != null) onChanged(selected);
  }

  @override
  Widget build(BuildContext context) {
    final hasValue = selectedDepartment != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(left: 4, bottom: 7),
          child: Text(
            'Department',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: kAppDeepNavy,
            ),
          ),
        ),
        Material(
          color: kAuthFieldBg,
          borderRadius: BorderRadius.circular(28),
          child: InkWell(
            key: const ValueKey('department-picker'),
            borderRadius: BorderRadius.circular(28),
            onTap: () => _showDepartmentOptions(context),
            child: Container(
              constraints: const BoxConstraints(minHeight: 55),
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
              decoration: BoxDecoration(
                border: Border.all(
                  color: hasValue
                      ? kAppRoyalBlue.withValues(alpha: 0.45)
                      : kAuthBorder,
                  width: 1.1,
                ),
                borderRadius: BorderRadius.circular(28),
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.account_balance_outlined,
                    color: hasValue ? kAppRoyalBlue : kAuthTextMuted,
                    size: 19,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      selectedDepartment ?? 'Select your department',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: hasValue
                            ? kAuthTextDark
                            : const Color(0xFF94A3B8),
                        fontSize: 14.5,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  const Icon(
                    Icons.keyboard_arrow_down_rounded,
                    color: kAuthTextMuted,
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class AuthPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final bool isLoading;
  final IconData? icon;

  const AuthPrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.isLoading = false,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: 54,
      child: ElevatedButton(
        onPressed: isLoading ? null : onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: kAppDeepNavy,
          foregroundColor: Colors.white,
          disabledBackgroundColor: kAppDeepNavy.withValues(alpha: 0.55),
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(28),
          ),
          textStyle: const TextStyle(
            fontSize: 15.5,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.1,
          ),
        ),
        child: isLoading
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(
                  color: Colors.white,
                  strokeWidth: 2.4,
                ),
              )
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(label),
                  if (icon != null) ...[
                    const SizedBox(width: 8),
                    Icon(icon, size: 18),
                  ],
                ],
              ),
      ),
    );
  }
}
