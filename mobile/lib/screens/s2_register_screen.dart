import 'package:flutter/material.dart';
import '../services/api_service.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import 'phone_setup_screen.dart';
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
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  bool _otpSent = false;
  bool _phoneStepShown = false;
  String? _previewOtpHint;
  bool _consentGiven = false;
  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isLoading = false;
  bool _isLoadingDepartments = true;
  String? _departmentsError;
  String? _selectedDepartment;
  List<String> _departments = [];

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
    _loadDepartments();
  }

  @override
  void dispose() {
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

  Future<void> _loadDepartments() async {
    setState(() {
      _isLoadingDepartments = true;
      _departmentsError = null;
    });
    try {
      final departments = await widget.api.getStudentDepartments();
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
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _departments = [];
        _departmentsError = error.toString().replaceAll('Exception: ', '');
        _isLoadingDepartments = false;
      });
    }
  }

  bool _validateRegistrationDetails() {
    final name = _nameController.text.trim();
    final index = _indexController.text.trim();
    final email = _emailController.text.trim();

    if (_selectedDepartment == null) {
      showAppErrorDialog(
        context,
        title: 'Department required',
        message: 'Select your department before continuing.',
      );
      return false;
    }
    if (name.isEmpty || index.isEmpty || email.isEmpty) {
      showAppErrorDialog(
        context,
        title: 'Registration could not continue',
        message:
            'Please enter your full name, index number, and university email.',
      );
      return false;
    }
    return true;
  }

  void _continueToPhone() {
    if (!_validateRegistrationDetails()) return;
    setState(() => _phoneStepShown = true);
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
      showAppErrorDialog(
        context,
        title: 'Phone number needed',
        message: 'Enter a valid phone number with 7 to 15 digits.',
      );
      return;
    }

    setState(() {
      _isLoading = true;
    });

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
      final nextScreen = user.phone?.trim().isNotEmpty == true
          ? S3FaceCaptureScreen(api: widget.api, user: user)
          : PhoneSetupScreen(api: widget.api, user: user);
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => nextScreen),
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
                        setState(() {
                          _otpSent = false;
                          _phoneStepShown = true;
                        });
                      } else if (_phoneStepShown) {
                        setState(() => _phoneStepShown = false);
                      } else {
                        Navigator.of(context).maybePop();
                      }
                    },
                  ),
                  const SizedBox(height: 18),
                  AuthHeader(
                    title: _otpSent
                        ? 'Verify & Secure'
                        : _phoneStepShown
                            ? 'Add your phone number'
                            : 'Create your account',
                    subtitle: _otpSent
                        ? 'Enter the 6-digit code sent to ${_emailController.text.trim()}, set your password, and accept consent.'
                        : _phoneStepShown
                            ? 'Add your phone number before we email your verification code.'
                            : 'Choose your department and enter your details. You can register before joining a class; only matching classes in your department will appear.',
                  ),
                  const SizedBox(height: 20),
                  AuthStepBar(
                    currentStep: _otpSent
                        ? 3
                        : _phoneStepShown
                            ? 2
                            : 1,
                    labels: const ['Details', 'Phone', 'Verify', 'Face Scan'],
                  ),
                  const SizedBox(height: 20),
                  AuthCard(
                    child: !_otpSent
                        ? (_phoneStepShown
                            ? Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  AuthLabeledField(
                                    label: 'Phone Number',
                                    controller: _phoneController,
                                    hintText: 'e.g. +233 24 123 4567',
                                    prefixIcon: Icons.phone_outlined,
                                    keyboardType: TextInputType.phone,
                                    textInputAction: TextInputAction.done,
                                    onSubmitted: (_) => _sendOtp(),
                                  ),
                                  const SizedBox(height: 14),
                                  Text(
                                    'We will email a 6-digit code to ${_emailController.text.trim()}. Check Spam/Junk if it does not arrive.',
                                    style: const TextStyle(
                                      color: kAuthTextMuted,
                                      fontSize: 12,
                                      height: 1.45,
                                    ),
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
                                    const LinearProgressIndicator()
                                  else if (_departmentsError != null)
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          _departmentsError!,
                                          style: const TextStyle(
                                            color: Colors.red,
                                            fontSize: 12,
                                          ),
                                        ),
                                        TextButton(
                                          onPressed: _loadDepartments,
                                          child: const Text('Retry loading'),
                                        ),
                                      ],
                                    )
                                  else
                                    AuthDepartmentPicker(
                                      departments: _departments,
                                      selectedDepartment: _selectedDepartment,
                                      onChanged: (department) => setState(
                                        () => _selectedDepartment = department,
                                      ),
                                    ),
                                  const SizedBox(height: 14),
                                  AuthLabeledField(
                                    label: 'Email Address',
                                    controller: _emailController,
                                    hintText: 'e.g. ama.boateng@university.edu',
                                    prefixIcon: Icons.mail_outline_rounded,
                                    keyboardType: TextInputType.emailAddress,
                                    textInputAction: TextInputAction.done,
                                    onSubmitted: (_) => _continueToPhone(),
                                  ),
                                  const SizedBox(height: 22),
                                  AuthPrimaryButton(
                                    label: 'Continue',
                                    isLoading: _isLoading,
                                    onPressed: _continueToPhone,
                                  ),
                                ],
                              ))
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
                                  child: Wrap(
                                    alignment: WrapAlignment.center,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    spacing: 8,
                                    children: [
                                      const Icon(Icons.key_rounded,
                                          size: 16, color: kAuthBlack),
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
                              Wrap(
                                alignment: WrapAlignment.spaceBetween,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  TextButton.icon(
                                    onPressed: _isLoading
                                        ? null
                                        : () => setState(() {
                                              _otpSent = false;
                                              _phoneStepShown = false;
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
                              const Padding(
                                padding: EdgeInsets.only(top: 8),
                                child: Text(
                                  'No code yet? Check your Spam/Junk folder, then resend it.',
                                  style: TextStyle(
                                    color: kAuthTextMuted,
                                    fontSize: 12,
                                    height: 1.4,
                                  ),
                                ),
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
                                          'I consent to encrypted face-template creation, encrypted storage of my registration portrait, and self-hosted face matching. Lecturers of classes linked to my student account can view my portrait while biometric consent is active. Revoking consent deletes my portrait and face template. Flagged check-in photos are encrypted and deleted after 30 days. Biometric matching does not prove liveness or approve attendance; check-ins may still require lecturer review.',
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
                                label: 'Create Account',
                                isLoading: _isLoading,
                                onPressed: _completeRegistration,
                              ),
                            ],
                          ),
                  ),
                  const SizedBox(height: 28),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 4,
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
