import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import 'forgot_password_screen.dart';
import 's2_register_screen.dart';
import 's4_my_classes_screen.dart';
import 'phone_setup_screen.dart';
import 's3_face_capture_screen.dart';
import 'department_setup_screen.dart';

class S1LoginScreen extends StatefulWidget {
  final ApiService api;
  const S1LoginScreen({super.key, required this.api});

  @override
  State<S1LoginScreen> createState() => _S1LoginScreenState();
}

class _S1LoginScreenState extends State<S1LoginScreen>
    with SingleTickerProviderStateMixin {
  final _indexController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  bool _rememberMe = true;
  bool _isLoading = false;
  final LocalAuthentication _localAuth = LocalAuthentication();
  bool _canCheckBiometrics = false;
  bool _hasSavedCredentials = false;

  late final AnimationController _animController;
  late final Animation<double> _fadeIn;
  late final Animation<Offset> _slideUp;

  @override
  void initState() {
    super.initState();
    _checkBiometrics();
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

  Future<void> _checkBiometrics() async {
    if (kIsWeb) return;
    try {
      final canCheck = await _localAuth.canCheckBiometrics;
      final isDeviceSupported = await _localAuth.isDeviceSupported();
      final hasCreds = await widget.api.hasSavedBiometricCredentials();
      if (mounted) {
        setState(() {
          _canCheckBiometrics = canCheck || isDeviceSupported;
          _hasSavedCredentials = hasCreds;
        });
      }
    } catch (_) {}
  }

  Future<void> _authenticateBiometrics() async {
    try {
      final creds = await widget.api.getSavedBiometricCredentials();
      if (creds == null) {
        if (!mounted) return;
        showAppToast(
          context,
          type: AppPopupType.info,
          title: 'Set Up Biometric Unlock',
          message:
              'Sign in once with "Remember me" checked so your phone can unlock automatically with your fingerprint or Face ID next time.',
        );
        return;
      }
      final authenticated = await _localAuth.authenticate(
        localizedReason: 'Verify device biometric or PIN to sign in',
        options:
            const AuthenticationOptions(stickyAuth: true, biometricOnly: false),
      );
      if (authenticated && mounted) {
        _indexController.text = creds.indexNumber;
        _passwordController.text = creds.password;
        _rememberMe = true;
        _login();
      }
    } catch (e) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Biometric sign-in failed',
        message: e.toString().replaceAll('Exception: ', ''),
      );
    }
  }

  @override
  void dispose() {
    _animController.dispose();
    _indexController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  void _login() async {
    final index = _indexController.text.trim();
    final password = _passwordController.text.trim();
    if (index.isEmpty || password.isEmpty) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Credentials Required',
        message:
            'Enter your student index number and password to log in.',
      );
      return;
    }
    if (index.contains('@')) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Index Number Only',
        message:
            'Use your student index number to log in. Email login is disabled.',
      );
      return;
    }

    setState(() => _isLoading = true);

    try {
      final user = await widget.api.login(
        indexOrEmail: index,
        password: password,
        rememberMe: _rememberMe,
      );
      if (!mounted) return;
      if (!user.departmentActive) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => DepartmentSetupScreen(api: widget.api, user: user),
          ),
        );
        return;
      }
      if (user.phone?.trim().isNotEmpty != true) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => PhoneSetupScreen(api: widget.api, user: user),
          ),
        );
        return;
      }
      if (!user.faceEnrolled && user.biometricConsentActive) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(
            builder: (_) => S3FaceCaptureScreen(api: widget.api, user: user),
          ),
        );
        return;
      }
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(
          builder: (_) => S4MyClassesScreen(
              api: widget.api, studentIndex: user.indexNumber, user: user),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      final message = e.toString().replaceAll('Exception: ', '');
      showAppErrorDialog(
        context,
        title: 'Sign-in unsuccessful',
        message: message.contains('Failed to fetch') ||
                message.contains('SocketException') ||
                message.contains('Connection refused')
            ? "We couldn't connect to the campus server. Check your connection and try again."
            : message,
      );
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthWaveScaffold(
      distributeVertically: true,
      topBar: AuthTopBar(
        title: 'Log in',
        onHelp: () => showAuthFaqModal(context, isRegister: false),
        onBack: () {
          if (Navigator.of(context).canPop()) {
            Navigator.of(context).pop();
          } else {
            Navigator.of(context).pushReplacementNamed('/');
          }
        },
      ),
      bodyContent: FadeTransition(
        opacity: _fadeIn,
        child: SlideTransition(
          position: _slideUp,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Image.asset(
                  'assets/images/rollcallgo_logo_tight.png',
                  key: const ValueKey('login-logo'),
                  height: 104,
                  fit: BoxFit.contain,
                ),
              ),
              const SizedBox(height: 14),
              const AuthHeader(
                title: 'Welcome back!',
                subtitle: 'Sign in with your student index number.',
              ),
              const SizedBox(height: 26),
              AuthLabeledField(
                label: 'Student Index Number',
                controller: _indexController,
                hintText: 'e.g. 5231001 or BC/ICT/22/075',
                prefixIcon: Icons.badge_outlined,
                keyboardType: TextInputType.text,
                textInputAction: TextInputAction.next,
                onChanged: (_) => setState(() {}),
                suffixIcon: _indexController.text.trim().isNotEmpty &&
                        !_indexController.text.contains('@')
                    ? const Icon(
                        Icons.check_circle_rounded,
                        color: kAppRoyalBlue,
                        size: 20,
                      )
                    : null,
              ),
              const SizedBox(height: 15),
              AuthLabeledField(
                label: 'Password',
                controller: _passwordController,
                hintText: 'Enter your password',
                prefixIcon: Icons.lock_outline_rounded,
                obscureText: _obscurePassword,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _login(),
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
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  GestureDetector(
                    onTap: () => setState(() => _rememberMe = !_rememberMe),
                    behavior: HitTestBehavior.opaque,
                    child: Row(
                      children: [
                        Semantics(
                          label: 'Remember me',
                          toggled: _rememberMe,
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 180),
                            width: 20,
                            height: 20,
                            decoration: BoxDecoration(
                              color:
                                  _rememberMe ? kAppDeepNavy : Colors.white,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: _rememberMe
                                    ? kAppDeepNavy
                                    : const Color(0xFFCBD5E1),
                              ),
                            ),
                            child: _rememberMe
                                ? const Icon(Icons.check_rounded,
                                    color: Colors.white, size: 14)
                                : null,
                          ),
                        ),
                        const SizedBox(width: 8),
                        const Text(
                          'Remember me',
                          style: TextStyle(
                            fontSize: 13,
                            color: kAuthTextMuted,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                  GestureDetector(
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) =>
                              ForgotPasswordScreen(api: widget.api),
                        ),
                      );
                    },
                    child: const Text(
                      'Forgot password?',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: kAppRoyalBlue,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              AuthPrimaryButton(
                label: 'Log in',
                icon: Icons.arrow_forward_rounded,
                isLoading: _isLoading,
                onPressed: _login,
              ),
              if (_canCheckBiometrics) ...[
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: _isLoading ? null : _authenticateBiometrics,
                  icon: const Icon(Icons.fingerprint_rounded,
                      size: 20, color: kAppDeepNavy),
                  label: Text(
                    _hasSavedCredentials
                        ? 'Unlock with Device Biometrics'
                        : 'Biometric Unlock (Sign in once first)',
                    style: const TextStyle(
                      color: kAppDeepNavy,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                    backgroundColor: const Color(0xFFF8FAFC),
                    side: const BorderSide(color: kAuthBorder),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(28),
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 20),
              Wrap(
                alignment: WrapAlignment.center,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 4,
                runSpacing: 4,
                children: [
                  const Text(
                    "Don't have an account?",
                    style: TextStyle(
                      fontSize: 13.5,
                      color: kAuthTextMuted,
                    ),
                  ),
                  GestureDetector(
                    onTap: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (_) => S2RegisterScreen(api: widget.api),
                        ),
                      );
                    },
                    behavior: HitTestBehavior.opaque,
                    child: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                      child: Text(
                        'Sign up',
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
            ],
          ),
        ),
      ),
    );
  }
}
