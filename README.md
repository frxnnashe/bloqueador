# Bloqueador Ligero

Extension local para Chrome y navegadores compatibles con Manifest V3. Usa reglas declarativas del navegador para bloquear redes de anuncios conocidas y un content script chico para bloquear popups, popunders, overlays y banners invasivos.

## Instalar en Chrome

1. Abrir `chrome://extensions`.
2. Activar `Modo de desarrollador`.
3. Elegir `Cargar descomprimida`.
4. Seleccionar la carpeta `D:\Dev\bloqueador`.

## Uso

- El icono de la extension permite activar o desactivar el bloqueo.
- `Modo compatible para este sitio` permite recursos de red del dominio actual, pero mantiene el bloqueo de popups.
- En `Opciones` se puede activar el modo estricto para paginas con popups agresivos.

## Publicacion oficial

Se puede publicar en Chrome Web Store si cumple las politicas vigentes de Google y se registra una cuenta de desarrollador. La extension ya usa Manifest V3 y `declarativeNetRequest`, que es el camino correcto para Chrome moderno. Para publicarla conviene revisar la descripcion publica, completar las declaraciones de privacidad del panel de Chrome Web Store y subir el paquete `.zip` de distribucion.

## Limites reales

YouTube cambia seguido sus mecanismos de anuncios. Esta extension reduce anuncios visuales y bloquea endpoints conocidos, pero no puede garantizar bloqueo perfecto permanente sin mantener las reglas. En paginas de peliculas con popups agresivos, el modo estricto suele ayudar, aunque algun sitio podria necesitar una regla especifica.
