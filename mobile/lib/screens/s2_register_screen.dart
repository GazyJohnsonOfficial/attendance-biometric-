import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import 's3_face_capture_screen.dart';
import 's12_dispute_claim_screen.dart';

class S2RegisterScreen extends StatefulWidget {
  final ApiService api;
  const S2RegisterScreen({super.key, required this.api});

  @override
  State<S2RegisterScreen> createState() => _S2RegisterScreenState();
}

class _S2RegisterScreenState extends State<S2RegisterScreen>
    with SingleTickerProviderStateMixin {
  final _nameController = TextEditingController();
  final _indexController = TextEditingController();
  final _emailController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  bool _otpSent = false;
  String? _previewOtpHint;
  bool _consentGiven = false;
  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isLoading = false;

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
    _nameController.dispose();
    _indexController.dispose();
    _emailController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  void _sendOtp() async {
    final name = _nameController.text.trim();
    final index = _indexController.text.trim();
    final email = _emailController.text.trim();

    if (name.isEmpty || index.isEmpty || email.isEmpty) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message:
            'Please enter your full name, index number, and university email.',
      );
      return;
    }

    setState(() {
      _isLoading = true;
    });

    try {
      final res = await widget.api
          .registerStart(fullName: name, indexNumber: index, email: email);
      if (!mounted) return;
      setState(() {
        _otpSent = true;
        _previewOtpHint = res['previewOtp'];
        if (_previewOtpHint != null) {
          _otpController.text = _previewOtpHint!;
        }
      });
    } catch (e) {
      final msg = e.toString().replaceAll('Exception: ', '');
      if (msg.contains('already registered')) {
        _promptIndexTaken(index, email, name);
      } else {
        if (mounted) {
          showAppErrorDialog(
            context,
            title: 'Registration could not continue',
            message: msg,
          );
        }
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _promptIndexTaken(String index, String email, String name) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => S12DisputeClaimScreen(
          api: widget.api,
          indexNumber: index,
          email: email,
          fullName: name,
        ),
      ),
    );
  }

  void _completeRegistration() async {
    final index = _indexController.text.trim();
    final email = _emailController.text.trim();
    final code = _otpController.text.trim();
    final pass = _passwordController.text.trim();
    final confirm = _confirmPasswordController.text.trim();

    if (code.length != 6) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message: 'Enter the 6-digit verification code sent to your email.',
      );
      return;
    }
    if (pass.length < 8) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message: 'Password must be at least 8 characters.',
      );
      return;
    }
    if (pass != confirm) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message: 'Passwords do not match.',
      );
      return;
    }
    if (!_consentGiven) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message: 'Please accept the biometric consent notice to proceed.',
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      final user = await widget.api.registerVerify(
        indexNumber: index,
        email: email,
        code: code,
        password: pass,
        consentGiven: _consentGiven,
      );

      if (!mounted) return;
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => S3FaceCaptureScreen(api: widget.api, user: user),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message: e.toString().replaceAll('Exception: ', ''),
      );
    } finally {
      if (mounted) setState(() => _isLoading = false);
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
                  AuthTopBar(
                    onBack: () {
                      if (_otpSent) {
                        setState(() => _otpSent = false);
                      } else {
                        Navigator.of(context).maybePop();
                      }
                    },
                  ),
                  const SizedBox(height: 18),
                  AuthHeader(
                    title: _otpSent ? 'Verify & Secure' : 'Create your account',
                    subtitle: _otpSent
                        ? 'Enter the 6-digit code sent to ${_emailController.text.trim()}, set your password, and accept consent.'
                        : 'Provide your details to create your student account.',
                  ),
                  const SizedBox(height: 20),
                  AuthStepBar(
                    currentStep: _otpSent ? 2 : 1,
                    labels: const ['Details', 'Verify & Key', 'Face Scan'],
                  ),
                  const SizedBox(height: 20),
                  AuthCard(
                    child: !_otpSent
                        ? Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AuthLabeledField(
                                label: 'Full Name',
                                controller: _nameController,
                                hintText: 'e.g. Ama Boateng',
                                prefixIcon: Icons.person_outline_rounded,
                                textInputAction: TextInputAction.next,
                              ),
                              const SizedBox(height: 14),
                              AuthLabeledField(
                                label: 'Student Index Number',
                                controller: _indexController,
                                hintText: 'e.g. 5231001',
                                prefixIcon: Icons.badge_outlined,
                                keyboardType: TextInputType.number,
                                textInputAction: TextInputAction.next,
                              ),
                              const SizedBox(height: 14),
                              AuthLabeledField(
                                label: 'Email Address',
                                controller: _emailController,
                                hintText: 'e.g. ama.boateng@university.edu',
                                prefixIcon: Icons.mail_outline_rounded,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _sendOtp(),
                              ),
                              const SizedBox(height: 22),
                              AuthPrimaryButton(
                                label: 'Send 6-Digit Code',
                                isLoading: _isLoading,
                                onPressed: _sendOtp,
                              ),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (_previewOtpHint != null) ...[
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 11),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF3F4F6),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: kAuthBorder),
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      const Icon(Icons.key_rounded,
                                          size: 16, color: kAuthBlack),
                                      const SizedBox(width: 8),
                                      Text(
                                        'Verification code: $_previewOtpHint',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                          color: kAuthBlack,
                                          fontSize: 13,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 14),
                              ],
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  TextButton.icon(
                                    onPressed: _isLoading
                                        ? null
                                        : () => setState(() {
                                              _otpSent = false;
                                            }),
                                    icon: const Icon(Icons.edit_outlined,
                                        size: 15, color: kAuthTextMuted),
                                    label: const Text(
                                      'Change details',
                                      style: TextStyle(
                                          fontSize: 12, color: kAuthTextMuted),
                                    ),
                                  ),
                                  TextButton(
                                    onPressed: _isLoading ? null : _sendOtp,
                                    child: const Text(
                                      'Resend code',
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: kAuthBlack,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              AuthLabeledField(
                                label: '6-Digit Email Code',
                                controller: _otpController,
                                hintText: 'Enter 6-digit code',
                                prefixIcon: Icons.security_rounded,
                                keyboardType: TextInputType.number,
                                textInputAction: TextInputAction.next,
                              ),
                              const SizedBox(height: 14),
                              AuthLabeledField(
                                label: 'Create Password (min. 8 characters)',
                                controller: _passwordController,
                                hintText: 'Set a strong password',
                                prefixIcon: Icons.lock_outline_rounded,
                                obscureText: _obscurePassword,
                                textInputAction: TextInputAction.next,
                                suffixIcon: IconButton(
                                  icon: Icon(
                                    _obscurePassword
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                    color: kAuthTextMuted,
                                    size: 19,
                                  ),
                                  onPressed: () => setState(() =>
                                      _obscurePassword = !_obscurePassword),
                                ),
                              ),
                              const SizedBox(height: 14),
                              AuthLabeledField(
                                label: 'Confirm Password',
                                controller: _confirmPasswordController,
                                hintText: 'Re-enter your password',
                                prefixIcon: Icons.lock_outline_rounded,
                                obscureText: _obscureConfirm,
                                textInputAction: TextInputAction.done,
                                suffixIcon: IconButton(
                                  icon: Icon(
                                    _obscureConfirm
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                    color: kAuthTextMuted,
                                    size: 19,
                                  ),
                                  onPressed: () => setState(
                                      () => _obscureConfirm = !_obscureConfirm),
                                ),
                              ),
                              const SizedBox(height: 16),

                              // Consent Notice Card (Act 843 + Photo Visibility + Device Key Binding)
                              GestureDetector(
                                onTap: () => setState(
                                    () => _consentGiven = !_consentGiven),
                                child: Container(
                                  padding: const EdgeInsets.all(13),
                                  decoration: BoxDecoration(
                                    color: kAuthFieldBg,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: _consentGiven
                                          ? kAuthBlack
                                          : kAuthBorder,
                                    ),
                                  ),
                                  child: Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      SizedBox(
                                        width: 22,
                                        height: 22,
                                        child: Checkbox(
                                          value: _consentGiven,
                                          activeColor: kAuthBlack,
                                          shape: RoundedRectangleBorder(
                                            borderRadius:
                                                BorderRadius.circular(5),
                                          ),
                                          onChanged: (v) => setState(
                                              () => _consentGiven = v ?? false),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      const Expanded(
                                        child: Text(
                                          'I consent to biometric face verification under Ghana Act 843. Lecturers of classes I join will view my registration portrait, and this account will bind to this phone.',
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: kAuthTextMuted,
                                            height: 1.4,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              const SizedBox(height: 20),
                              AuthPrimaryButton(
                                label: 'Continue to Face Capture',
                                isLoading: _isLoading,
                                onPressed: _completeRegistration,
                              ),
                            ],
                          ),
                  ),
                  const SizedBox(height: 28),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Text(
                        'Already have an account? ',
                        style: TextStyle(fontSize: 13, color: kAuthTextMuted),
                      ),
                      GestureDetector(
                        onTap: () => Navigator.pop(context),
                        child: const Text(
                          'Sign in',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: kAuthBlack,
                          ),
                        ),
                      ),
                    ],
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
