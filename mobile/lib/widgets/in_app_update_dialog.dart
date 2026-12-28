import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../services/app_update_service.dart';
import '../theme/app_design.dart';

Future<void> showInAppUpdateDialog(
  BuildContext context, {
  required AppReleaseInfo release,
}) async {
  await showDialog<void>(
    context: context,
    barrierDismissible: !release.mandatory,
    builder: (ctx) => _InAppUpdateDialog(release: release),
  );
}

class _InAppUpdateDialog extends StatefulWidget {
  final AppReleaseInfo release;

  const _InAppUpdateDialog({required this.release});

  @override
  State<_InAppUpdateDialog> createState() => _InAppUpdateDialogState();
}

class _InAppUpdateDialogState extends State<_InAppUpdateDialog> {
  bool _isUpdating = false;
  double? _progress;
  String? _statusMessage;
  String? _errorMessage;

  Future<void> _startUpdate() async {
    if (_isUpdating) return;
    setState(() {
      _isUpdating = true;
      _progress = kIsWeb ? null : 0.0;
      _errorMessage = null;
      _statusMessage =
          kIsWeb ? 'Applying update...' : 'Downloading update inside Rollcallgo...';
    });

    try {
      final outcome = await AppUpdateService.installUpdate(
        release: widget.release,
        onProgress: (value) {
          if (!mounted) return;
          setState(() {
            _progress = value;
            if (value != null) {
              _statusMessage =
                  'Downloading update... ${(value * 100).round()}%';
            }
          });
        },
      );
      if (!mounted) return;
      if (outcome == InAppUpdateOutcome.needsInstallPermission) {
        setState(() {
          _isUpdating = false;
          _statusMessage =
              'Permission opened in Settings. Allow Rollcallgo to install updates, then tap Update Now again.';
        });
        return;
      }
      if (outcome == InAppUpdateOutcome.launchedInstaller) {
        setState(() {
          _isUpdating = false;
          _statusMessage =
              'Installer opened. Tap Update on the Android prompt to keep your account and finish.';
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isUpdating = false;
        _progress = null;
        _statusMessage = null;
        _errorMessage = e.toString().replaceAll('Exception: ', '');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !widget.release.mandatory && !_isUpdating,
      child: Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 380),
          decoration: BoxDecoration(
            color: kAppCardWhite,
            borderRadius: BorderRadius.circular(28),
            boxShadow: kCardShadow,
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.fromLTRB(22, 22, 22, 20),
                decoration: const BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [kAppDeepNavy, kAppRoyalBlue],
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: const Icon(
                        Icons.system_update_rounded,
                        color: Colors.white,
                        size: 24,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'APP UPDATE AVAILABLE',
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 1.0,
                              color: Colors.white.withValues(alpha: 0.78),
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'New Update Ready (${widget.release.version})',
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                              letterSpacing: -0.2,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(22, 20, 22, 22),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      widget.release.releaseNotes,
                      style: const TextStyle(
                        fontSize: 13.5,
                        color: kAppTextMuted,
                        height: 1.5,
                      ),
                    ),
                    if (_isUpdating || _statusMessage != null) ...[
                      const SizedBox(height: 16),
                      if (_isUpdating)
                        ClipRRect(
                          borderRadius: BorderRadius.circular(999),
                          child: LinearProgressIndicator(
                            value: _progress,
                            minHeight: 7,
                            backgroundColor: const Color(0xFFE2E8F0),
                            valueColor: const AlwaysStoppedAnimation<Color>(
                              kAppRoyalBlue,
                            ),
                          ),
                        ),
                      if (_statusMessage != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          _statusMessage!,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: kAppDeepNavy,
                          ),
                        ),
                      ],
                    ],
                    if (_errorMessage != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF2F2),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: const Color(0xFFFECACA)),
                        ),
                        child: Text(
                          _errorMessage!,
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFFB91C1C),
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 20),
                    ElevatedButton(
                      onPressed: _isUpdating ? null : _startUpdate,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: kAppDeepNavy,
                        foregroundColor: Colors.white,
                        minimumSize: const Size.fromHeight(50),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                      child: Text(
                        _isUpdating ? 'Updating...' : 'Update Now',
                        style: const TextStyle(
                          fontSize: 14.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    if (!widget.release.mandatory && !_isUpdating) ...[
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: () => Navigator.of(context).pop(),
                        style: TextButton.styleFrom(
                          foregroundColor: kAppTextMuted,
                          minimumSize: const Size.fromHeight(42),
                        ),
                        child: const Text(
                          'Later',
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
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
