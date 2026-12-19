# Para hacer las pruebas

Todo lo que sirve para probar lo del [plan 1](../01-donde-se-guarda-el-trabajo.md) a mano: los servidores de prueba y
los instructivos. Los veredictos no van acá: van en las tablas del plan.

| Qué | Para qué | Dónde |
|-----|----------|-------|
| Registrar opensoma en GitHub | El trámite para que ande «Iniciar sesión con GitHub» en github.com | [registrar-github.md](registrar-github.md) |
| Registrar opensoma en GitLab | Lo mismo para gitlab.com | [registrar-gitlab.md](registrar-gitlab.md) |
| Registrar opensoma en un GitLab propio | Lo que hace el administrador del GitLab de una empresa | [registrar-gitlab-servidor-propio.md](registrar-gitlab-servidor-propio.md) |
| GitLab local | Probar «Iniciar sesión con GitLab» como en el servidor de una empresa | [gitlab-prueba/README.md](gitlab-prueba/README.md) |
| Las tres pruebas con el GitLab | Iniciar sesión, que la sesión siga y se corte, y usuario con clave de acceso | [gitlab-prueba/PRUEBAS.md](gitlab-prueba/PRUEBAS.md) |
| SonarQube local | El `docker-compose.yml` listo para levantar | [sonarqube-prueba/](sonarqube-prueba/docker-compose.yml) |
| GitLab y SonarQube en otra PC | Los servidores en una PC potente y opensoma en otra, por la red | [servidores-en-otra-pc.md](servidores-en-otra-pc.md) |

Además, fuera de esta carpeta:

- Cómo configurar SonarQube en opensoma, paso a paso: [sonarqube.md](../../docs/es/integraciones/sonarqube.md).
- Cómo armar el instalador de Windows: [instalador-windows.md](../../docs/es/escritorio/instalador-windows.md).
- El equipo Java con SonarQube: `D:\opensoma-packs\IA\v.02\java-v0.3.zip` (se importa desde **Equipos**).

**En qué orden conviene probar**

1. Con una PC: el GitLab local y sus tres pruebas.
2. SonarQube local con el equipo `java-v0.3`.
3. Con dos PCs: los servidores en la otra PC.

Nunca se anota una clave ni un token en estos documentos.
