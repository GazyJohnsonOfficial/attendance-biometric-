import 'dart:async';

import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import '../widgets/rollcall_page_loader.dart';
import 's12_dispute_claim_screen.dart';
import 'registration_welcome_screen.dart';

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
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  bool _otpSent = false;
  String? _previewOtpHint;
  bool _consentGiven = false;
  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isLoading = false;
  bool _isLoadingDepartments = true;
  String? _departmentsError;
  String? _selectedDepartment;
  List<String> _departments = [];

  int _resendCooldown = 0;
  Timer? _resendTimer;
  bool _showSlowDepartmentHint = false;
  Timer? _departmentSlowTimer;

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
    _loadDepartments();
  }

  @override
  void dispose() {
    _resendTimer?.cancel();
    _departmentSlowTimer?.cancel();
    _animController.dispose();
    _nameController.dispose();
    _indexController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    _resendTimer?.cancel();
    setState(() => _resendCooldown = 45);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted || _resendCooldown <= 1) {
        timer.cancel();
        if (mounted) setState(() => _resendCooldown = 0);
      } else {
        setState(() => _resendCooldown -= 1);
      }
    });
  }

  Future<void> _loadDepartments() async {
    _departmentSlowTimer?.cancel();
    setState(() {
      _isLoadingDepartments = true;
      _departmentsError = null;
      _showSlowDepartmentHint = false;
    });
    _departmentSlowTimer = Timer(const Duration(seconds: 6), () {
      if (mounted && _isLoadingDepartments) {
        setState(() => _showSlowDepartmentHint = true);
      }
    });
    try {
      final departments = await widget.api.getStudentDepartments();
      _departmentSlowTimer?.cancel();
      if (!mounted) return;
      setState(() {
        _departments = departments;
        if (_selectedDepartment != null &&
            !departments.contains(_selectedDepartment)) {
          _selectedDepartment = null;
        }
        if (departments.isEmpty) {
          _departmentsError =
              'No active departments are available. Contact student services.';
        }
        _isLoadingDepartments = false;
        _showSlowDepartmentHint = false;
      });
    } catch (error) {
      _departmentSlowTimer?.cancel();
      if (!mounted) return;
      setState(() {
        _departments = [];
        _departmentsError = error.toString().replaceAll('Exception: ', '');
        _isLoadingDepartments = false;
        _showSlowDepartmentHint = false;
      });
    }
  }

  bool _validateRegistrationDetails() {
    final name = _nameController.text.trim();
    final index = _indexController.text.trim();
    final email = _emailController.text.trim();

    if (_selectedDepartment == null) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Department Required',
        message: 'Select your academic department before continuing.',
      );
      return false;
    }
    if (name.isEmpty || index.isEmpty || email.isEmpty) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Missing Details',
        message:
            'Enter your full name, index number, and email address.',
      );
      return false;
    }
    return true;
  }

  void _sendOtp() async {
    if (!_validateRegistrationDetails()) return;
    final name = _nameController.text.trim();
    final index = _indexController.text.trim();
    final email = _emailController.text.trim();
    final phone = _phoneController.text.trim().replaceAll(
          RegExp(r'[\s().-]'),
          '',
        );
    if (!RegExp(r'^\+?\d{7,15}$').hasMatch(phone)) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Valid Phone Needed',
        message: 'Enter a valid phone number containing 7 to 15 digits.',
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      final res = await widget.api.registerStart(
        fullName: name,
        indexNumber: index,
        email: email,
        department: _selectedDepartment!,
        phone: phone,
      );
      if (!mounted) return;
      setState(() {
        _otpSent = true;
        _previewOtpHint = res['previewOtp'];
        if (_previewOtpHint != null) {
          _otpController.text = _previewOtpHint!;
        }
      });
      _startResendCooldown();
      showAppToast(
        context,
        type: AppPopupType.success,
        title: 'Verification Code Sent',
        message: 'Check $email for your 6-digit verification code.',
      );
    } catch (e) {
      final msg = e.toString().replaceAll('Exception: ', '');
      if (msg.contains('already registered')) {
        _promptIndexTaken(index, email, name);
      } else if (mounted) {
        showAppErrorDialog(
          context,
          title: 'Registration could not continue',
          message: msg,
        );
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
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Verification Code Needed',
        message: 'Enter the 6-digit verification code sent to your email.',
      );
      return;
    }
    if (pass.length < 8) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Password Too Short',
        message: 'Use at least 8 characters to secure your student account.',
      );
      return;
    }
    if (pass != confirm) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Passwords Do Not Match',
        message: 'Confirm password must match the password you entered above.',
      );
      return;
    }
    if (!_consentGiven) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Consent Required',
        message: 'Accept the biometric consent notice below to continue.',
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      await widget.api.registerVerify(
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
          builder: (_) => RegistrationWelcomeScreen(api: widget.api),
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

  Widget _buildDetailsStep() {
    return Column(
      key: const ValueKey('register-step-details'),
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
          keyboardType: TextInputType.text,
          textInputAction: TextInputAction.next,
        ),
        const SizedBox(height: 14),
        if (_isLoadingDepartments)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const RollcallInlineSkeletonBar(
                label: 'Loading university departments...',
              ),
              if (_showSlowDepartmentHint) ...[
                const SizedBox(height: 6),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton.icon(
                    onPressed: _loadDepartments,
                    icon: const Icon(Icons.refresh_rounded, size: 16),
                    label: const Text(
                      'Taking a moment — tap to retry',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
              ],
            ],
          )
        else if (_departmentsError != null)
          AppErrorState(
            title: 'Departments could not load',
            message: _departmentsError!,
            actionLabel: 'Try Again',
            onAction: _loadDepartments,
          )
        else
          AuthDepartmentPicker(
            departments: _departments,
            selectedDepartment: _selectedDepartment,
            onChanged: (department) =>
                setState(() => _selectedDepartment = department),
          ),
        const SizedBox(height: 14),
        AuthLabeledField(
          label: 'Phone Number',
          controller: _phoneController,
          hintText: 'e.g. +233 24 123 4567',
          prefixIcon: Icons.phone_outlined,
          keyboardType: TextInputType.phone,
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
        const SizedBox(height: 24),
        AuthPrimaryButton(
          label: 'Continue & Send Code',
          icon: Icons.arrow_forward_rounded,
          isLoading: _isLoading,
          onPressed: _sendOtp,
        ),
      ],
    );
  }

  Widget _buildVerifyStep() {
    final pass = _passwordController.text;
    final confirm = _confirmPasswordController.text;
    final passwordsMatch = pass.length >= 8 && pass == confirm;

    return Column(
      key: const ValueKey('register-step-verify'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: const Color(0xFFEFF6FF),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Row(
            children: [
              const Icon(
                Icons.mark_email_read_outlined,
                color: kAppRoyalBlue,
                size: 19,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Verification email sent to',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: kAuthTextMuted,
                      ),
                    ),
                    Text(
                      _emailController.text.trim(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: kAppDeepNavy,
                      ),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: _isLoading
                    ? null
                    : () => setState(() => _otpSent = false),
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  minimumSize: const Size(0, 32),
                ),
                child: const Text(
                  'Edit',
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: kAppRoyalBlue,
                  ),
                ),
              ),
            ],
          ),
        ),
        if (_previewOtpHint != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: const Color(0xFFFEF3C7),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Icon(Icons.key_rounded,
                    size: 16, color: Color(0xFF92400E)),
                const SizedBox(width: 8),
                Text(
                  'Preview code: $_previewOtpHint',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF92400E),
                    fontSize: 13,
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 16),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              '6-Digit Email Code',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: kAppDeepNavy,
              ),
            ),
            GestureDetector(
              onTap: (_isLoading || _resendCooldown > 0) ? null : _sendOtp,
              child: Text(
                _resendCooldown > 0
                    ? 'Resend in ${_resendCooldown}s'
                    : 'Resend code',
                style: TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  color:
                      _resendCooldown > 0 ? kAuthTextMuted : kAppRoyalBlue,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        AuthOtpInput(controller: _otpController),
        const Padding(
          padding: EdgeInsets.only(top: 7),
          child: Text(
            'Tap boxes to enter the 6-digit code. Check Spam/Junk if needed.',
            style: TextStyle(
              color: kAuthTextMuted,
              fontSize: 12,
            ),
          ),
        ),
        const SizedBox(height: 16),
        AuthLabeledField(
          label: 'Create Password (min. 8 characters)',
          controller: _passwordController,
          hintText: 'Set a strong password',
          prefixIcon: Icons.lock_outline_rounded,
          obscureText: _obscurePassword,
          textInputAction: TextInputAction.next,
          onChanged: (_) => setState(() {}),
          suffixIcon: IconButton(
            icon: Icon(
              _obscurePassword
                  ? Icons.visibility_off_outlined
                  : Icons.visibility_outlined,
              color: kAuthTextMuted,
              size: 19,
            ),
            onPressed: () =>
                setState(() => _obscurePassword = !_obscurePassword),
          ),
        ),
        const SizedBox(height: 10),
        AuthPasswordStrengthBar(password: pass),
        const SizedBox(height: 14),
        AuthLabeledField(
          label: 'Confirm Password',
          controller: _confirmPasswordController,
          hintText: 'Re-enter your password',
          prefixIcon: Icons.lock_outline_rounded,
          obscureText: _obscureConfirm,
          textInputAction: TextInputAction.done,
          onChanged: (_) => setState(() {}),
          suffixIcon: IconButton(
            icon: Icon(
              _obscureConfirm
                  ? Icons.visibility_off_outlined
                  : Icons.visibility_outlined,
              color: kAuthTextMuted,
              size: 19,
            ),
            onPressed: () =>
                setState(() => _obscureConfirm = !_obscureConfirm),
          ),
        ),
        if (passwordsMatch) ...[
          const SizedBox(height: 8),
          const Row(
            children: [
              Icon(
                Icons.check_circle_rounded,
                size: 15,
                color: Color(0xFF059669),
              ),
              SizedBox(width: 6),
              Text(
                'Passwords match',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: Color(0xFF059669),
                ),
              ),
            ],
          ),
        ],
        const SizedBox(height: 16),

        // Consent Notice Card (Act 843 + Photo Visibility + Device Key Binding)
        GestureDetector(
          onTap: () => setState(() => _consentGiven = !_consentGiven),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: _consentGiven ? const Color(0xFFEFF6FF) : kAuthFieldBg,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(
                color: _consentGiven ? kAppRoyalBlue : kAuthBorder,
                width: _consentGiven ? 1.5 : 1.0,
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  width: 22,
                  height: 22,
                  child: Checkbox(
                    value: _consentGiven,
                    activeColor: kAppDeepNavy,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(5),
                    ),
                    onChanged: (v) =>
                        setState(() => _consentGiven = v ?? false),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Text(
                            'Biometric Notice & Consent',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w700,
                              color: kAppDeepNavy,
                            ),
                          ),
                          const Spacer(),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: _consentGiven
                                  ? const Color(0xFFDCFCE7)
                                  : Colors.white,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              _consentGiven ? 'Accepted' : 'Required',
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w700,
                                color: _consentGiven
                                    ? const Color(0xFF047857)
                                    : kAuthTextMuted,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 5),
                      const Text(
                        'I consent to encrypted face-template creation, encrypted storage of my registration portrait, and self-hosted face matching. Lecturers of classes linked to my student account can view my portrait while biometric consent is active. Revoking consent deletes my portrait and face template. Flagged check-in photos are encrypted and deleted after 30 days. Biometric matching does not prove liveness or approve attendance; check-ins may still require lecturer review.',
                        style: TextStyle(
                          fontSize: 11.5,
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
        ),
        const SizedBox(height: 20),
        AuthPrimaryButton(
          label: 'Create account',
          icon: Icons.arrow_forward_rounded,
          isLoading: _isLoading,
          onPressed: _completeRegistration,
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return AuthWaveScaffold(
      topBar: AuthTopBar(
        title: 'Sign up',
        onHelp: () => showAuthFaqModal(context, isRegister: true),
        onBack: () {
          if (_otpSent) {
            setState(() => _otpSent = false);
          } else {
            Navigator.of(context).maybePop();
          }
        },
      ),
      bodyContent: FadeTransition(
        opacity: _fadeIn,
        child: SlideTransition(
          position: _slideUp,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AuthHeader(
                title: _otpSent ? 'Verify & Secure' : 'Create account',
                subtitle: _otpSent
                    ? 'Confirm your 6-digit code, set a strong password, and accept consent.'
                    : 'Register with your student details, department, and email.',
              ),
              const SizedBox(height: 18),
              AuthStepBar(
                currentStep: _otpSent ? 2 : 1,
                labels: const ['Details', 'Verify & Key', 'Face Scan'],
              ),
              const SizedBox(height: 20),
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 260),
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                transitionBuilder: (child, anim) {
                  return FadeTransition(
                    opacity: anim,
                    child: SlideTransition(
                      position: Tween<Offset>(
                        begin: const Offset(0.03, 0),
                        end: Offset.zero,
                      ).animate(anim),
                      child: child,
                    ),
                  );
                },
                child: _otpSent ? _buildVerifyStep() : _buildDetailsStep(),
              ),
            ],
          ),
        ),
      ),
      footerContent: Wrap(
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 4,
        runSpacing: 4,
        children: [
          const Text(
            'Already have an account?',
            style: TextStyle(fontSize: 13.5, color: kAuthTextMuted),
          ),
          GestureDetector(
            onTap: () => Navigator.pop(context),
            behavior: HitTestBehavior.opaque,
            child: const Padding(
              padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
              child: Text(
                'Log in',
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w800,
                  color: kAppDeepNavy,
                  decoration: TextDecoration.underline,
                  decorationColor: kAppDeepNavy,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
