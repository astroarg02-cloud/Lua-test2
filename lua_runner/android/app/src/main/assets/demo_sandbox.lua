-- Script de demostración para el motor Lua embebido (sandbox)
local pkg = host.target_package() or "ninguno"
print("Motor embebido iniciado. Objetivo: " .. pkg)

local i = 0
while i < 5 do
    i = i + 1
    print(string.format("Ciclo %d - clock=%.3fs", i, os.clock()))
    host.sleep(1000)
end

print("Demostración finalizada")
