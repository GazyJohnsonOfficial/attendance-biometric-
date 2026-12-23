# Biometric Attendance Security Configuration

This document outlines the configurable security settings for the biometric attendance system and provides a template for institutional risk assessment.

## Environment Variables

### Face Matching Thresholds

| Variable | Description | Default | Range |
|----------|-------------|---------|-------|
| `FACE_MATCH_COSINE_THRESHOLD` | Cosine similarity threshold for face matching (lower = stricter) | `0.363` | `0.0` - `1.0` |
| `FACE_MATCH_COSINE_THRESHOLD_MIN` | Minimum allowed threshold value for validation | `0.0` | - |
| `FACE_MATCH_COSINE_THRESHOLD_MAX` | Maximum allowed threshold value for validation | `1.0` | - |

**Guidance:**
- **Lower threshold (0.2-0.3)**: More strict, higher false rejection rate, lower false acceptance rate
- **Default threshold (0.363)**: OpenCV's LFW reference threshold, not institution-specific
- **Higher threshold (0.4-0.5)**: More lenient, lower false rejection rate, higher false acceptance rate

**Recommendation:** Validate with your specific population (diverse lighting, devices, demographics) before production deployment.

### Anti-Spoof Detection (PAD) Sensitivity

| Variable | Description | Default | Options |
|----------|-------------|---------|---------|
| `PAD_SENSITIVITY_MODE` | Anti-spoof detection sensitivity mode | `moderate` | `strict`, `moderate`, `lenient` |

**Mode Descriptions:**
- **strict**: Trusts the anti-spoof model more, `PAD_MODEL_UNVALIDATED` flag is NOT added. Model predictions of "spoof" are treated as spoof.
- **moderate**: Balanced approach, `PAD_MODEL_UNVALIDATED` flag IS added. Model predictions are passed through with uncertainty handling.
- **lenient**: More permissive, `PAD_MODEL_UNVALIDATED` flag IS added. Model predictions of "spoof" may be downgraded to "uncertain".

**Guidance:**
- Use **strict** only after independent validation of the anti-spoof model on your population
- Use **moderate** for initial deployment with lecturer review for flagged check-ins
- Use **lenient** only if you experience high false positive rates and have strong alternative controls

### Liveness Prompts

| Variable | Description | Default | Options |
|----------|-------------|---------|---------|
| `LIVENESS_PROMPTS_ENABLED` | Comma-separated list of enabled liveness prompts | `turn_head,blink_twice,smile` | See list below |

**Available Prompts:**
- `turn_head` - Turn head to either side
- `turn_head_left` - Turn head slightly left
- `turn_head_right` - Turn head slightly right
- `blink_twice` - Blink and capture with eyes closed
- `smile` - Smile naturally
- `tilt_up` - Tilt head up slightly
- `tilt_down` - Tilt head down slightly

**Guidance:**
- More prompts = stronger security but higher user friction
- Minimum recommended: 3 prompts
- Include head rotation + blink + facial expression for best coverage

## Institutional Risk Assessment Template

Complete this section before production deployment to document your institutional risk decisions.

### Section 1: Population Characteristics

- [ ] Student population size: _____
- [ ] Demographic diversity (age, ethnicity, gender): ___________________________
- [ ] Device diversity (Android versions, camera quality): ______________________
- [ ] Typical lighting conditions in classrooms: ________________________________
- [ ] Any known accessibility considerations: __________________________________

### Section 2: Threshold Validation

- [ ] Face match threshold tested with representative sample: _____ students
- [ ] False acceptance rate observed: _____%
- [ ] False rejection rate observed: _____%
- [ ] Chosen threshold: _____
- [ ] Justification for chosen threshold: _______________________________________

### Section 3: Anti-Spoof Validation

- [ ] Anti-spoof model tested with presentation attack samples: [ ] Yes [ ] No
- [ ] If yes, attack types tested: ____________________________________________
- [ ] Observed detection rate: _____%
- [ ] Chosen PAD sensitivity mode: _____
- [ ] Justification for chosen mode: __________________________________________

### Section 4: Security Controls

- [ ] Lecturer review enabled for: [ ] All check-ins [ ] Flagged only [ ] None
- [ ] GPS accuracy threshold: _____ meters
- [ ] Maximum check-in attempts per window: _____
- [ ] Evidence retention period: _____ days
- [ ] Incident response plan documented: [ ] Yes [ ] No

### Section 5: Monitoring & Audit

- [ ] Security audit logging enabled: [ ] Yes [ ] No
- [ ] Alert threshold for suspicious patterns: _____ attempts in _____ minutes
- [ ] Review frequency for flagged check-ins: [ ] Daily [ ] Weekly [ ] Per session
- [ ] escalation procedure for fraud incidents: _______________________________

### Section 6: Privacy & Compliance

- [ ] Biometric consent notice version: _____
- [ ] Legal review completed: [ ] Yes [ ] No
- [ ] Data retention policy documented: [ ] Yes [ ] No
- [ ] Student data deletion process documented: [ ] Yes [ ] No
- [ ] Compliance with applicable regulations (GDPR, FERPA, etc.): ______________

### Section 7: Risk Acceptance

**Institution acknowledges that:**

1. The face match threshold of _____ is not a validated institutional threshold and may not provide the stated accuracy guarantees
2. The anti-spoof model has known error rates (3.8% ACER on CelebA-Spoof, 16.33% ACER on LCC_FASD) and has not been independently validated for this institution
3. Motion detection is uncalibrated and does not prove active liveness
4. A face match or anti-spoof prediction should not be interpreted as proof of liveness without independent validation
5. All check-ins with security flags will require lecturer review unless explicitly configured otherwise

**Authorized by:** _____________________________
**Title:** _____________________________
**Date:** _____________________________
**Signature:** _____________________________

## Security Flags Reference

The following flags are added to attendance records based on security checks:

| Flag | Description | Triggers Review |
|------|-------------|-----------------|
| `FACE_MATCH_PASSED` | Face similarity met threshold | No |
| `FACE_MATCH_MISMATCH` | Face similarity below threshold | Yes |
| `FACE_MATCH_UNAVAILABLE` | Face matching failed or unavailable | Yes |
| `FACE_EVIDENCE_INVALID` | Invalid photo evidence (no face, multiple faces, etc.) | Yes |
| `FACE_EVIDENCE_MISSING` | No photo evidence provided | Yes |
| `PAD_MODEL_PREDICTED_SPOOF` | Anti-spoof model predicted presentation attack | Yes |
| `PAD_MODEL_UNCERTAIN` | Anti-spoof model uncertain | Yes |
| `PAD_MODEL_UNAVAILABLE` | Anti-spoof model unavailable | Yes |
| `PAD_MODEL_UNVALIDATED` | Anti-spoof model not independently validated | Conditional |
| `PAD_SENSITIVITY_STRICT` | PAD in strict mode | No |
| `PAD_SENSITIVITY_MODERATE` | PAD in moderate mode | Yes |
| `PAD_SENSITIVITY_LENIENT` | PAD in lenient mode | Yes |
| `LIVENESS_MOTION_NOT_OBSERVED` | No motion detected between frames | Yes |
| `LIVENESS_MOTION_UNVERIFIED` | Motion detection uncertain or not run | Yes |
| `LIVENESS_UNVERIFIED` | Server-side liveness not validated | Advisory |
| `CLIENT_LIVENESS_REJECTED` | On-device liveness check failed | Yes |
| `MOCK_LOCATION` | GPS detected as mock location | Yes |
| `GEO_LOW_ACCURACY` | GPS accuracy below threshold | Yes |
| `LATE` | Check-in after late threshold | No |

## Monitoring & Incident Response

### Security Audit Log Events

The system logs the following security events for fraud pattern monitoring:

1. **checkin_attempt** - Every check-in attempt
2. **checkin_success** - Successful check-in with full details
3. **checkin_failure** - Failed check-in with reason
4. **suspicious_pattern** - Rapid check-in attempts (>10 in 5 minutes)

### Recommended Monitoring

1. **Daily**: Review flagged check-ins requiring lecturer review
2. **Weekly**: Analyze security flag patterns for anomalies
3. **Monthly**: Review false positive/negative rates and adjust thresholds
4. **Incident**: Immediate review of any `suspicious_pattern` alerts

### Escalation Procedure

1. Detect suspicious pattern (rapid attempts, multiple spoof flags, etc.)
2. Review affected student's check-in history
3. Verify with lecturer if in-person attendance was observed
4. If fraud confirmed: lock account, notify student services, document incident
5. If false positive: adjust thresholds, investigate root cause

## References

- OpenCV Face Recognition Documentation: https://docs.opencv.org/4.13.0/d0/dd4/tutorial_dnn_face.html
- SFace LFW Threshold: 0.363 (reference, not validated)
- Anti-Spoof Model: Open Model Zoo anti-spoof-mn3 (CelebA-Spoof: 3.8% ACER, LCC_FASD: 16.33% ACER)
- Mobile Liveness: Google ML Kit Face Detection (probability-based heuristics)
