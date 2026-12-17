import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import '../../domain/entities/access_state.dart';
import '../providers/access_provider.dart';
import '../widgets/pill_button.dart';

class AccessGateScreen extends ConsumerStatefulWidget {
  const AccessGateScreen({super.key});

  @override
  ConsumerState<AccessGateScreen> createState() => _AccessGateScreenState();
}

class _AccessGateScreenState extends ConsumerState<AccessGateScreen> {
  final TextEditingController _keyController = TextEditingController();

  @override
  void dispose() {
    _keyController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();
    await ref.read(accessProvider.notifier).submitKey(_keyController.text);
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider);
    final accent = Theme.of(context).colorScheme.primary;
    final subtleColor = Theme.of(context)
        .textTheme
        .bodySmall
        ?.color
        ?.withValues(alpha: 0.72);

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(18),
                    child: Image.asset(
                      'assets/images/app_icon.png',
                      width: 68,
                      height: 68,
                      fit: BoxFit.cover,
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Lua6',
                    style: TextStyle(
                      fontSize: 26,
                      fontWeight: FontWeight.w700,
                      letterSpacing: -0.4,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      letterSpacing: 0.3,
                      color: subtleColor,
                    ),
                  ),
                  const SizedBox(height: 28),
                  _buildBody(context, access, accent, subtleColor),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    AccessState access,
    Color accent,
    Color? subtleColor,
  ) {
    switch (access.phase) {
      case AccessGatePhase.checking:
        return Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
            child: Column(
              children: [
                const CircularProgressIndicator.adaptive(),
                const SizedBox(height: 16),
                const Text(
                  'Verificando acceso',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                Text(
                  'Consultando estado de Lua6 en Seis6...',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13.5, color: subtleColor),
                ),
              ],
            ),
          ),
        );

      case AccessGatePhase.maintenance:
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              children: [
                const Icon(
                  Icons.engineering_rounded,
                  size: 40,
                  color: Color(0xFFFF9500),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Aplicación en mantenimiento',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Text(
                  access.statusMessage ??
                      'Lua6 se encuentra en mantenimiento temporal desde el panel Seis6.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, color: subtleColor),
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: PillButton(
                    label: 'Reintentar',
                    backgroundColor: accent,
                    onPressed: () =>
                        ref.read(accessProvider.notifier).checkAccess(),
                  ),
                ),
              ],
            ),
          ),
        );

      case AccessGatePhase.networkError:
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              children: [
                const Icon(
                  Icons.wifi_off_rounded,
                  size: 40,
                  color: Color(0xFFFF3B30),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Sin conexión con Seis6',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 8),
                Text(
                  access.statusMessage ??
                      'Verifica tu conexión a internet para validar el acceso.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, color: subtleColor),
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: PillButton(
                    label: 'Reintentar',
                    backgroundColor: accent,
                    onPressed: () =>
                        ref.read(accessProvider.notifier).checkAccess(),
                  ),
                ),
              ],
            ),
          ),
        );

      case AccessGatePhase.requiresKey:
      case AccessGatePhase.freeAccess:
      case AccessGatePhase.authorizedWithKey:
        return Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Icon(Icons.vpn_key_rounded, color: accent, size: 22),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Text(
                        'Acceso con llave',
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'Ingresa tu llave de Seis6 para desbloquear Lua6.',
                  style: TextStyle(fontSize: 13.5, color: subtleColor),
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: _keyController,
                  enabled: !access.isValidatingKey,
                  textCapitalization: TextCapitalization.characters,
                  autocorrect: false,
                  enableSuggestions: false,
                  textInputAction: TextInputAction.done,
                  inputFormatters: [
                    _UpperCaseNoSpacesFormatter(),
                  ],
                  onSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    labelText: 'Llave de acceso',
                    hintText: 'SEIS6-XXXX-XXXX',
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                ),
                if (access.keyErrorMessage != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    access.keyErrorMessage!,
                    style: const TextStyle(
                      fontSize: 13,
                      color: Color(0xFFFF3B30),
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
                const SizedBox(height: 18),
                PillButton(
                  label: access.isValidatingKey
                      ? 'Validando...'
                      : 'Validar llave',
                  backgroundColor: accent,
                  onPressed: access.isValidatingKey ? null : _submit,
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: access.isValidatingKey
                      ? null
                      : () => ref.read(accessProvider.notifier).checkAccess(),
                  child: const Text('Verificar modo de acceso'),
                ),
              ],
            ),
          ),
        );
    }
  }
}

class _UpperCaseNoSpacesFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final cleaned = newValue.text.replaceAll(RegExp(r'\s+'), '').toUpperCase();
    final offset = cleaned.length < newValue.selection.baseOffset
        ? cleaned.length
        : (newValue.selection.baseOffset < 0
            ? cleaned.length
            : newValue.selection.baseOffset);
    return TextEditingValue(
      text: cleaned,
      selection: TextSelection.collapsed(offset: offset),
    );
  }
}
