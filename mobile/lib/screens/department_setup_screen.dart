import 'package:flutter/material.dart';
import '../models/student_models.dart';
import '../services/api_service.dart';
import '../theme/app_design.dart';
import '../widgets/auth_ui.dart';
import '../widgets/error_result.dart';
import 'phone_setup_screen.dart';
import 's3_face_capture_screen.dart';
import 's4_my_classes_screen.dart';

class DepartmentSetupScreen extends StatefulWidget {
  final ApiService api;
  final StudentUser user;

  const DepartmentSetupScreen({
    super.key,
    required this.api,
    required this.user,
  });

  @override
  State<DepartmentSetupScreen> createState() => _DepartmentSetupScreenState();
}

class _DepartmentSetupScreenState extends State<DepartmentSetupScreen> {
  List<String> _departments = [];
  String? _selectedDepartment;
  String? _loadError;
  bool _isLoading = true;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _loadDepartments();
  }

  Future<void> _loadDepartments() async {
    setState(() {
      _isLoading = true;
      _loadError = null;
    });
    try {
      final departments = await widget.api.getStudentDepartments();
      if (!mounted) return;
      setState(() {
        _departments = departments;
        if (departments.isEmpty) {
          _loadError =
              'No active departments are available. Contact student services.';
        }
        _isLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _departments = [];
        _loadError = error.toString().replaceAll('Exception: ', '');
        _isLoading = false;
      });
    }
  }

  Future<void> _saveDepartment() async {
    final department = _selectedDepartment;
    if (department == null) {
      showAppToast(
        context,
        type: AppPopupType.warning,
        title: 'Department Required',
        message: 'Select your department before continuing.',
      );
      return;
    }

    setState(() => _isSaving = true);
    try {
      await widget.api.saveStudentDepartment(department: department);
      if (!mounted) return;
      final user = widget.api.currentUser ?? widget.user;
      final Widget nextScreen;
      if (user.phone?.trim().isNotEmpty != true) {
        nextScreen = PhoneSetupScreen(api: widget.api, user: user);
      } else if (!user.faceEnrolled && user.biometricConsentActive) {
        nextScreen = S3FaceCaptureScreen(api: widget.api, user: user);
      } else {
        nextScreen = S4MyClassesScreen(
          api: widget.api,
          studentIndex: user.indexNumber,
          user: user,
        );
      }
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => nextScreen),
      );
    } catch (error) {
      if (!mounted) return;
      showAppErrorDialog(
        context,
        title: 'Department could not be saved',
        message: error.toString().replaceAll('Exception: ', ''),
        actionLabel: 'Try Again',
        onAction: _saveDepartment,
      );
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuthWaveScaffold(
      topBar: const AuthTopBar(title: 'Department'),
      bodyContent: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AuthHeader(
            title: widget.user.department?.isNotEmpty == true
                ? 'Choose an active department'
                : 'Select your department',
            subtitle:
                'Your class access is limited to this department. Only matching classes from its lecturers will appear.',
          ),
          const SizedBox(height: 24),
          if (_isLoading)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
              decoration: BoxDecoration(
                color: kAuthFieldBg,
                borderRadius: BorderRadius.circular(28),
                border: Border.all(color: kAuthBorder),
              ),
              child: const Row(
                children: [
                  SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: kAppRoyalBlue,
                    ),
                  ),
                  SizedBox(width: 12),
                  Text(
                    'Loading university departments...',
                    style: TextStyle(
                      fontSize: 13.5,
                      color: kAuthTextMuted,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              ),
            )
          else if (_loadError != null)
            AppErrorState(
              title: 'Departments could not load',
              message: _loadError!,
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
          const SizedBox(height: 24),
          AuthPrimaryButton(
            label: 'Save Department',
            icon: Icons.arrow_forward_rounded,
            isLoading: _isSaving,
            onPressed: _isLoading || _loadError != null ? null : _saveDepartment,
          ),
        ],
      ),
    );
  }
}
