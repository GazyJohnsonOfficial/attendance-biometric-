import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';

class ForgotPasswordScreen extends StatefulWidget {
  final ApiService api;

  const ForgotPasswordScreen({super.key, required this.api});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen>
    with SingleTickerProviderStateMixin {
  final _emailController = TextEditingController();
  final _codeController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  bool _isSending = false;
  bool _sent = false;
  bool _complete = false;
  String? _challengeId;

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
    _codeController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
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

    if (_sent) {
      if (_codeController.text.trim().length != 6) {
        showAppErrorDialog(
          context,
          title: 'Reset code required',
          message: 'Enter the 6-digit code sent to your registered email.',
        );
        return;
      }
      if (_passwordController.text.length < 6 ||
          _passwordController.text != _confirmPasswordController.text) {
        showAppErrorDialog(
          context,
          title: 'Password could not be updated',
          message:
              'Use a password with at least 6 characters and make sure both password fields match.',
        );
        return;
      }
    }

    setState(() => _isSending = true);
    try {
      if (!_sent) {
        _challengeId = await widget.api.requestPasswordReset(value);
        if (!mounted) return;
        setState(() => _sent = true);
      } else {
        final challengeId = _challengeId;
        if (challengeId == null) {
          throw StateError('Password reset challenge is missing.');
        }
        await widget.api.completePasswordReset(
          challengeId: challengeId,
          code: _codeController.text.trim(),
          newPassword: _passwordController.text,
        );
        if (!mounted) return;
        setState(() => _complete = true);
      }
    } catch (error) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: _sent
            ? 'Password could not be updated'
            : 'Reset request could not be sent',
        message: error.toString().replaceAll('Exception: ', ''),
      );
    } finally {
      if (mounted) setState(() => _isSending = false);
    }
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
                    child: _complete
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
                                'Password Updated',
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w800,
                                  color: kAuthTextDark,
                                ),
                              ),
                              const SizedBox(height: 8),
                              const Text(
                                'Your password has been updated. Sign in with your new password.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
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
                        : !_sent
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  AuthLabeledField(
                                    label: 'Index Number or University Email',
                                    controller: _emailController,
                                    hintText:
                                        'e.g. 5231001 or ama@university.edu',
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
                              )
                            : Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  const Text(
                                    'Enter the code sent to your registered email and choose a new password.',
                                    style: TextStyle(
                                      color: kAuthTextMuted,
                                      fontSize: 13,
                                      height: 1.45,
                                    ),
                                  ),
                                  const SizedBox(height: 18),
                                  AuthLabeledField(
                                    label: '6-digit reset code',
                                    controller: _codeController,
                                    hintText: '000000',
                                    prefixIcon: Icons.password_rounded,
                                    keyboardType: TextInputType.number,
                                  ),
                                  const SizedBox(height: 14),
                                  AuthLabeledField(
                                    label: 'New password',
                                    controller: _passwordController,
                                    hintText: 'At least 6 characters',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: true,
                                  ),
                                  const SizedBox(height: 14),
                                  AuthLabeledField(
                                    label: 'Confirm new password',
                                    controller: _confirmPasswordController,
                                    hintText: 'Enter the password again',
                                    prefixIcon: Icons.lock_outline_rounded,
                                    obscureText: true,
                                  ),
                                  const SizedBox(height: 20),
                                  AuthPrimaryButton(
                                    label: 'Update Password',
                                    isLoading: _isSending,
                                    onPressed: _submit,
                                    icon: Icons.check_rounded,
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
