# The exact versions this project builds with and is checked against. Other scripts source this file.
BLOOD_VERSION=v0.0.29
BLOOD_SHA256_LINUX=9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083
BLOOD_SHA256_WINDOWS=d171ec135ccffc0ef69a218c25bcb349578775ad614adc26799cbc832d1388bb
MAPLIBRE_VERSION=6.23.1
MAPLIBRE_COMMIT=4598385389ccba024dff049ff39e7925ae555e29
MAPLIBRE_SHA256=4737512e1c38a5ca48213669e895c8bf22ee18c967917900117f829d9aef08cd
MAPLIBRE_SPEC_VERSION=27.6.0 # The style spec that this MapLibre follows.
MAPLIBRE_SPEC_COMMIT=f8fea9feae04037ae517ef183fad3a6b84a3f424
PIXELMATCH_VERSION=8.0.0
PIXELMATCH_SHA256=ab59d4c4ec73fbf456c72cbd8200b1529a76142fd9291de72a62ba6e3a845e75
FONTSOURCE=( # The fonts of MapLibre's picture tests, from the @fontsource packages its tests name.
  "noto-sans-devanagari 5.3.2 d342afbe6e65cbcdcc74ca18f50ce88457fc99ebe8e517a58a9a4325dce94ed5"
  "noto-sans-hebrew 5.3.1 6a28a6e409aaa14fa74e9a463ac9263c74a6a0f385d0ee7f7822b1716e68e5a9"
  "noto-sans-khmer 5.3.1 710043293c20d6b39212e01c6e428e602fc6c768d76c13722bd8b3c7fdeb5da5"
  "noto-sans-myanmar 5.3.1 aad382b82e4208f2b236ab8dda8c20bed369d05cef860581fb819a70f9d256c2"
  "noto-sans-thai 5.3.1 d2b7b03dc62a37a157b26d3521a9da1dc345885ac9f1bdbbb565aa3db7db7c1b"
)
RHUMB_TILE_COMMIT=4e040b56f689d5e78972b39eb9a33620425b8c9c
SAMPLES_SHA256=( # The hashes of samples/ in that commit.
  "1e2eab877ebea84850a1a5b7d215b5ff16e303f29177e77512569aab775c1a5e  island.rhumb"
  "30cccb1a48315f0f041b1f46d46627f0bfd97d00802ba4edcded23569a2cac5d  island.json"
  "a01a2e63bc930761730d3b7c4cd85b8447d15945eb7499b34877845f808d9eae  streets.rhumb"
  "0bc69ece5185ae01a3eb0d74fb540603ef1bb42dd54ad31341f08cadeb3209a1  streets-mvt.zip"
)
