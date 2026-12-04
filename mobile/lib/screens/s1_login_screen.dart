import 'package:flutter/material.dart';
import 'package:local_auth/local_auth.dart';
import '../services/api_service.dart';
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

  late final AnimationController _animController;
  late final Animation<double> _fadeIn;
  late final Animation<Offset> _slideUp;

  @override
  void initState() {
    super.initState();
    _checkBiometrics();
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

  Future<void> _checkBiometrics() async {
    try {
      final canCheck = await _localAuth.canCheckBiometrics;
      final isDeviceSupported = await _localAuth.isDeviceSupported();
      if (mounted) {
        setState(() => _canCheckBiometrics = canCheck || isDeviceSupported);
      }
    } catch (_) {}
  }

  Future<void> _authenticateBiometrics() async {
    try {
      final authenticated = await _localAuth.authenticate(
        localizedReason: 'Verify device biometric or PIN to sign in',
        options:
            const AuthenticationOptions(stickyAuth: true, biometricOnly: false),
      );
      if (authenticated && mounted) {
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
      showAppErrorDialog(
        context,
        title: 'Sign-in unsuccessful',
        message:
            'Please enter your index number or university email and password.',
      );
      return;
    }

    setState(() {
      _isLoading = true;
    });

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
            ? "We couldn't connect. Check your internet connection and try again."
            : message,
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
            child: LayoutBuilder(
              builder: (context, constraints) {
                final content = SizedBox(
                  width: constraints.maxWidth,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        AuthTopBar(
                          onBack: () {
                            if (Navigator.of(context).canPop()) {
                              Navigator.of(context).pop();
                            } else {
                              Navigator.of(context).pushReplacementNamed('/');
                            }
                          },
                        ),
                        const SizedBox(height: 18),
                        Center(
                          child: Image.asset(
                            'assets/images/rollcallgo_logo.png',
                            key: const ValueKey('login-logo'),
                            width: 42,
                            height: 50,
                            fit: BoxFit.contain,
                          ),
                        ),
                        const SizedBox(height: 12),
                        const AuthHeader(
                          title: 'Welcome Back',
                          subtitle:
                              'Sign in with your student account to continue.',
                        ),
                        const SizedBox(height: 22),
                        AuthCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              AuthLabeledField(
                                label: 'Index Number or Email Address',
                                controller: _indexController,
                                hintText: 'Enter your index number or email',
                                prefixIcon: Icons.mail_outline_rounded,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.next,
                              ),
                              const SizedBox(height: 16),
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
                                  onPressed: () => setState(() =>
                                      _obscurePassword = !_obscurePassword),
                                ),
                              ),
                              const SizedBox(height: 14),
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  GestureDetector(
                                    onTap: () => setState(
                                        () => _rememberMe = !_rememberMe),
                                    behavior: HitTestBehavior.opaque,
                                    child: Row(
                                      children: [
                                        Semantics(
                                          label: 'Remember me',
                                          toggled: _rememberMe,
                                          child: GestureDetector(
                                            onTap: () => setState(() =>
                                                _rememberMe = !_rememberMe),
                                            child: AnimatedContainer(
                                              duration: const Duration(
                                                  milliseconds: 180),
                                              width: 38,
                                              height: 22,
                                              padding: const EdgeInsets.all(2),
                                              alignment: _rememberMe
                                                  ? Alignment.centerRight
                                                  : Alignment.centerLeft,
                                              decoration: BoxDecoration(
                                                color: _rememberMe
                                                    ? kAuthBlack
                                                    : const Color(0xFFE5E7EB),
                                                borderRadius:
                                                    BorderRadius.circular(20),
                                              ),
                                              child: Container(
                                                width: 18,
                                                height: 18,
                                                decoration: const BoxDecoration(
                                                  color: Colors.white,
                                                  shape: BoxShape.circle,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        const Text(
                                          'Remember me',
                                          style: TextStyle(
                                            fontSize: 12.5,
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
                                                ForgotPasswordScreen(
                                                    api: widget.api)),
                                      );
                                    },
                                    child: const Text(
                                      'Forgot password?',
                                      style: TextStyle(
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w700,
                                        color: kAuthTextDark,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 22),
                              AuthPrimaryButton(
                                label: 'Sign In',
                                isLoading: _isLoading,
                                onPressed: _login,
                              ),
                              if (_canCheckBiometrics) ...[
                                const SizedBox(height: 12),
                                OutlinedButton.icon(
                                  onPressed: _isLoading
                                      ? null
                                      : _authenticateBiometrics,
                                  icon: const Icon(Icons.fingerprint_rounded,
                                      size: 20, color: kAuthBlack),
                                  label: const Text(
                                    'Unlock with Device Biometrics',
                                    style: TextStyle(
                                      color: kAuthBlack,
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size.fromHeight(48),
                                    side: const BorderSide(color: kAuthBorder),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(28),
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 28),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Text(
                              'Don’t have an account? ',
                              style: TextStyle(
                                  fontSize: 13, color: kAuthTextMuted),
                            ),
                            GestureDetector(
                              onTap: () {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                      builder: (_) =>
                                          S2RegisterScreen(api: widget.api)),
                                );
                              },
                              child: const Text(
                                'Sign Up',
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
                );

                if (MediaQuery.viewInsetsOf(context).bottom > 0) {
                  return SingleChildScrollView(child: content);
                }

                return FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.topCenter,
                  child: content,
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}
