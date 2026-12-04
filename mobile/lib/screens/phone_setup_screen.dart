import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import 's3_face_capture_screen.dart';
import 's4_my_classes_screen.dart';

class PhoneSetupScreen extends StatefulWidget {
  final ApiService api;
  final StudentUser user;

  const PhoneSetupScreen({
    super.key,
    required this.api,
    required this.user,
  });

  @override
  State<PhoneSetupScreen> createState() => _PhoneSetupScreenState();
}

class _PhoneSetupScreenState extends State<PhoneSetupScreen> {
  late final TextEditingController _phoneController;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _phoneController = TextEditingController(text: widget.user.phone ?? '');
  }

  @override
  void dispose() {
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _savePhone() async {
    final phone = _phoneController.text.trim();
    final normalized = phone.replaceAll(RegExp(r'[\s().-]'), '');
    if (!RegExp(r'^\+?\d{7,15}$').hasMatch(normalized)) {
      showAppErrorDialog(
        context,
        title: 'Phone number needed',
        message: 'Enter a valid phone number with 7 to 15 digits.',
      );
      return;
    }

    setState(() => _isLoading = true);
    try {
      await widget.api.saveStudentPhone(phone: phone);
      if (!mounted) return;
      final user = widget.api.currentUser ?? widget.user;
      final nextScreen = !user.faceEnrolled && user.biometricConsentActive
          ? S3FaceCaptureScreen(api: widget.api, user: user)
          : S4MyClassesScreen(
              api: widget.api,
              studentIndex: user.indexNumber,
              user: user,
            );
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => nextScreen),
      );
    } catch (error) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Phone number could not be saved',
        message: error.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _savePhone,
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
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const AuthTopBar(),
              const SizedBox(height: 18),
              const AuthHeader(
                title: 'Add your phone number',
                subtitle:
                    'Your email is verified. Save a phone number to finish account setup.',
              ),
              const SizedBox(height: 20),
              const AuthStepBar(
                currentStep: 3,
                labels: ['Details', 'Verify', 'Phone', 'Face Scan'],
              ),
              const SizedBox(height: 20),
              AuthCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    AuthLabeledField(
                      label: 'Phone Number',
                      controller: _phoneController,
                      hintText: 'e.g. +233 24 123 4567',
                      prefixIcon: Icons.phone_outlined,
                      keyboardType: TextInputType.phone,
                      textInputAction: TextInputAction.done,
                      onSubmitted: (_) => _savePhone(),
                    ),
                    const SizedBox(height: 14),
                    const Text(
                      'Your number is added to matching lecturer rosters only when their phone field is blank. Existing roster numbers are kept.',
                      style: TextStyle(
                        color: kAuthTextMuted,
                        fontSize: 12,
                        height: 1.45,
                      ),
                    ),
                    const SizedBox(height: 20),
                    AuthPrimaryButton(
                      label: 'Save Phone Number',
                      isLoading: _isLoading,
                      onPressed: _savePhone,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
