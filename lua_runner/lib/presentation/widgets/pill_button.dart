import 'package:material_ui/material_ui.dart';

class PillButton extends StatelessWidget {
  final String label;
  final VoidCallback? onPressed;
  final Color backgroundColor;
  final Color foregroundColor;
  final bool visualEnabled;

  const PillButton({
    super.key,
    required this.label,
    required this.onPressed,
    required this.backgroundColor,
    this.foregroundColor = Colors.white,
    this.visualEnabled = true,
  });

  @override
  Widget build(BuildContext context) {
    final active = onPressed != null && visualEnabled;
    return AnimatedOpacity(
      duration: const Duration(milliseconds: 160),
      curve: Curves.easeInOut,
      opacity: active ? 1.0 : 0.42,
      child: SizedBox(
        height: 52,
        child: Material(
          color: backgroundColor,
          borderRadius: BorderRadius.circular(26),
          child: InkWell(
            onTap: onPressed,
            borderRadius: BorderRadius.circular(26),
            child: Center(
              child: Text(
                label,
                style: TextStyle(
                  color: foregroundColor,
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  letterSpacing: -0.2,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
