import 'package:flutter/material.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen>
    with SingleTickerProviderStateMixin {
  final _emailController = TextEditingController();
  bool _isSending = false;
  bool _sent = false;

  late final AnimationController _animController;
  late final Animation<double> _fadeIn;
  late final Animation<Offset> _slideUp;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 650),
    );
    _fadeIn = CurvedAnimation(parent: _animController, curve: Curves.easeOut);
    _slideUp = Tween<Offset>(
      begin: const Offset(0, 0.05),
      end: Offset.zero,
    ).animate(
        CurvedAnimation(parent: _animController, curve: Curves.easeOutCubic));

    _animController.forward();
  }

  @override
  void dispose() {
    _animController.dispose();
    _emailController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final value = _emailController.text.trim();
    if (value.isEmpty) {
      showAppErrorDialog(
        context,
        title: 'Reset request could not be sent',
        message: 'Please enter your index number or university email.',
      );
      return;
    }

    setState(() => _isSending = true);

    await Future.delayed(const Duration(milliseconds: 500));
    if (!mounted) return;

    setState(() {
      _isSending = false;
      _sent = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kAuthBg,
      body: SafeArea(
        child: FadeTransition(
          opacity: _fadeIn,
          child: SlideTransition(
            position: _slideUp,
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const AuthTopBar(),
                  const SizedBox(height: 30),
                  const AuthHeader(
                    title: 'Forgot password?',
                    subtitle:
                        'Enter your university email or index number to request a password reset on your registered account.',
                  ),
                  const SizedBox(height: 30),
                  AuthCard(
                    child: _sent
                        ? Column(
                            children: [
                              Container(
                                width: 56,
                                height: 56,
                                decoration: const BoxDecoration(
                                  color: Color(0xFFF3F4F6),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.mark_email_read_outlined,
                                  color: kAuthBlack,
                                  size: 28,
                                ),
                              ),
                              const SizedBox(height: 14),
                              const Text(
                                'Reset Request Sent',
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                  color: kAuthTextDark,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                'If a student profile matches "${_emailController.text.trim()}", reset instructions have been sent to the registered university email.',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: kAuthTextMuted,
                                  height: 1.45,
                                ),
                              ),
                              const SizedBox(height: 22),
                              AuthPrimaryButton(
                                label: 'Back to Sign In',
                                onPressed: () => Navigator.of(context).pop(),
                              ),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AuthLabeledField(
                                label: 'Index Number or University Email',
                                controller: _emailController,
                                hintText: 'e.g. 5231001 or ama@university.edu',
                                prefixIcon: Icons.mail_outline_rounded,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _submit(),
                              ),
                              const SizedBox(height: 20),
                              AuthPrimaryButton(
                                label: 'Send Reset Instructions',
                                isLoading: _isSending,
                                onPressed: _submit,
                                icon: Icons.arrow_forward_rounded,
                              ),
                            ],
                          ),
                  ),
                  const SizedBox(height: 28),
                  GestureDetector(
                    onTap: () => Navigator.of(context).pop(),
                    child: const Text(
                      'Back to sign in',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: kAuthBlack,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
