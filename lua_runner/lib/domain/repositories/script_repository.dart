import '../entities/lua_script.dart';

abstract interface class ScriptRepository {
  Future<List<LuaScript>> listScripts();
  Future<LuaScript> importFromFilePicker();
  Future<LuaScript> importFromText({required String name, required String content});
  Future<LuaScript> renameScript(LuaScript script, String newName);
  Future<void> deleteScript(LuaScript script);
}
