import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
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
  bool _obscurePass = true;
  bool _obscureConfirm = true;
  String? _challengeId;

  late final AnimationController _animController;
  late final Animation<double> _fadeIn;
  late final Animation<Offset> _slideUp;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 500),
    );
    _fadeIn = CurvedAnimation(parent: _animController, curve: Curves.easeOut);
    _slideUp = Tween<Offset>(
      begin: const Offset(0, 0.03),
      end: Offset.zero,
    ).animate(
      CurvedAnimation(parent: _animController, curve: Curves.easeOutCubic),
    );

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
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Account Needed',
        message: 'Please enter your index number or email.',
      );
      return;
    }

    if (_sent) {
      if (_codeController.text.trim().length != 6) {
        showAppToast(
          context,
          type: AppPopupType.warning,
          title: 'Reset Code Needed',
          message: 'Enter the 6-digit code sent to your registered email.',
        );
        return;
      }
      if (_passwordController.text.length < 6 ||
          _passwordController.text != _confirmPasswordController.text) {
        showAppToast(
          context,
          type: AppPopupType.warning,
          title: 'Check Your Password',
          message:
              'Use at least 6 characters and ensure both password fields match.',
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
        showAppToast(
          context,
          type: AppPopupType.success,
          title: 'Reset Code Sent',
          message: 'Check your email for the 6-digit reset code.',
        );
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
    final String title = _complete
        ? 'Password updated'
        : _sent
            ? 'Check your email'
            : 'Forgot password?';
    final String subtitle = _complete
        ? 'Your credentials are refreshed and ready for sign in.'
        : _sent
            ? 'Enter the 6-digit code and set a new password.'
            : 'Enter your email or index number to reset access.';

    return AuthWaveScaffold(
      distributeVertically: true,
      topBar: const AuthTopBar(title: 'Account recovery'),
      bodyContent: FadeTransition(
        opacity: _fadeIn,
        child: SlideTransition(
          position: _slideUp,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              AuthHeader(title: title, subtitle: subtitle),
              const SizedBox(height: 26),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 260),
                child: _complete
                    ? Column(
                        key: const ValueKey('reset-complete'),
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Center(
                            child: Container(
                              width: 68,
                              height: 68,
                              decoration: const BoxDecoration(
                                color: Color(0xFFECFDF5),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(
                                Icons.mark_email_read_outlined,
                                color: Color(0xFF059669),
                                size: 32,
                              ),
                            ),
                          ),
                          const SizedBox(height: 18),
                          const Text(
                            'Your password has been updated. Sign in with your new credentials.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 13.5,
                              color: kAuthTextMuted,
                              height: 1.45,
                            ),
                          ),
                          const SizedBox(height: 24),
                          AuthPrimaryButton(
                            label: 'Back to Sign In',
                            icon: Icons.arrow_forward_rounded,
                            onPressed: () => Navigator.of(context).pop(),
                          ),
                        ],
                      )
                    : !_sent
                        ? Column(
                            key: const ValueKey('reset-request'),
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AuthLabeledField(
                                label: 'Index Number or Email',
                                controller: _emailController,
                                hintText: 'e.g. 5231001 or ama@university.edu',
                                prefixIcon: Icons.mail_outline_rounded,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _submit(),
                              ),
                              const SizedBox(height: 22),
                              AuthPrimaryButton(
                                label: 'Send Reset Code',
                                isLoading: _isSending,
                                onPressed: _submit,
                                icon: Icons.arrow_forward_rounded,
                              ),
                            ],
                          )
                        : Column(
                            key: const ValueKey('reset-verify'),
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              const Text(
                                '6-Digit Reset Code',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: kAppDeepNavy,
                                ),
                              ),
                              const SizedBox(height: 8),
                              AuthOtpInput(controller: _codeController),
                              const SizedBox(height: 16),
                              AuthLabeledField(
                                label: 'New Password',
                                controller: _passwordController,
                                hintText: 'At least 6 characters',
                                prefixIcon: Icons.lock_outline_rounded,
                                obscureText: _obscurePass,
                                suffixIcon: IconButton(
                                  icon: Icon(
                                    _obscurePass
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                    color: kAuthTextMuted,
                                    size: 19,
                                  ),
                                  onPressed: () => setState(
                                      () => _obscurePass = !_obscurePass),
                                ),
                              ),
                              const SizedBox(height: 14),
                              AuthLabeledField(
                                label: 'Confirm New Password',
                                controller: _confirmPasswordController,
                                hintText: 'Enter password again',
                                prefixIcon: Icons.lock_outline_rounded,
                                obscureText: _obscureConfirm,
                                suffixIcon: IconButton(
                                  icon: Icon(
                                    _obscureConfirm
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                    color: kAuthTextMuted,
                                    size: 19,
                                  ),
                                  onPressed: () => setState(() =>
                                      _obscureConfirm = !_obscureConfirm),
                                ),
                              ),
                              const SizedBox(height: 22),
                              AuthPrimaryButton(
                                label: 'Update Password',
                                isLoading: _isSending,
                                onPressed: _submit,
                                icon: Icons.check_rounded,
                              ),
                            ],
                          ),
              ),
            ],
          ),
        ),
      ),
      footerContent: GestureDetector(
        onTap: () => Navigator.of(context).pop(),
        child: const Text(
          'Back to sign in',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 13.5,
            fontWeight: FontWeight.w700,
            color: kAppRoyalBlue,
          ),
        ),
      ),
    );
  }
}
