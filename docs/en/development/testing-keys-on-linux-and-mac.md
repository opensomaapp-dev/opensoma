# Testing key encryption on Linux and macOS

opensoma stores the keys you load (Configuración → Claves) and the integrations' logins (Notion, Linear…)
**encrypted with each system's key store**. On Windows that is tested. On **Linux** and **macOS** the code is written
and tested against a simulated store, but **it still has to be checked on a real machine**: this guide is for doing
that check and writing down the result.

| System | Where the master key lives | Program opensoma uses | Status |
|---|---|---|---|
| Windows | Windows store (DPAPI) | PowerShell | Tested |
| Linux | Desktop keyring (GNOME Keyring, KWallet) | `secret-tool` | **Not tested yet** |
| macOS | Keychain | `security` | **Not tested yet** (no Mac was at hand) |

How it works: opensoma generates a random **master key**, stores it in the system keyring and encrypts the file
`~/.opensoma/secrets.json` with it (AES-256-GCM). The file copied to another machine or another account is useless.
The details are in [11 · Security and secrets](../architecture/11-security-and-secrets.md).

> **Do not paste real keys anywhere while testing.** Use a made-up value, such as `prueba-1234-abcd`. And if a command
> shows you the master key, do not copy it into a chat, a ticket or a commit.

## Before you start

1. Have opensoma running from source on that machine: follow [Build and run](build-and-run.md) (or
   [Install on Linux](../guide/15-install-on-linux.md)). In short:

```bash
git clone https://github.com/<your-user>/opensoma.git
```

```bash
cd opensoma && npm run install:all
```

```bash
npm run desktop
```

2. Have a **desktop session open** (not over SSH or in a terminal without a graphical environment): the keyring is
   unlocked when you log in.
3. If you already used opensoma on that machine, keep a copy of the keys file just in case:

```bash
cp ~/.opensoma/secrets.json ~/secrets.antes.json
```

## Linux (Ubuntu)

### 1. Install the keyring program

```bash
sudo apt install -y libsecret-tools
```

On Fedora and Arch the package is called `libsecret`. opensoma's `.deb` installer already requires it; with the
`.AppImage` or when running from source it has to be installed by hand.

### 2. Check that the keyring answers

```bash
printf 'hola' | secret-tool store --label="prueba opensoma" servicio prueba-opensoma
```

```bash
secret-tool lookup servicio prueba-opensoma
```

It has to print `hola`. If it hangs or fails, the keyring is not available in that session: opensoma will store the
keys unencrypted and will say so (see "If something looks different"). Delete the test entry:

```bash
secret-tool clear servicio prueba-opensoma
```

### 3. Load a test key in opensoma

Open opensoma, any project, **Configuración → Claves**, and load a made-up key (for example `PRUEBA_LINUX` with the
value `prueba-1234-abcd`).

- [ ] The screen says **"Se guardan cifradas con el llavero de tu sesión de Linux"** (They're saved encrypted with
      your Linux session's keyring).
- [ ] The key shows up in the list with only its last 4 characters (`abcd`).

### 4. Look at the file

```bash
cat ~/.opensoma/secrets.json
```

- [ ] It says `"protection": "keystore"`.
- [ ] The value of `PRUEBA_LINUX` starts with `v1:` and `prueba-1234-abcd` does **not** appear anywhere.

```bash
grep -c "prueba-1234-abcd" ~/.opensoma/secrets.json
```

It has to print `0`.

### 5. Check that the master key is in the keyring

Open the **Passwords and Keys** app (Seahorse) and look for an entry called **opensoma**. There is no need to open it.

- [ ] The `opensoma` entry exists.

### 6. Close, open and use

Close opensoma completely, open it again and go back to Claves.

- [ ] The key is still in the list.
- [ ] A session or a chat that uses a real key can read it (if you have an integration connected, try it).

### 7. What was already stored unencrypted

Only if you already had keys on that machine before this version: your file said `"protection": "file"`. After
opening opensoma and starting anything that uses the keys:

- [ ] The file switched to `"protection": "keystore"` and the old values are no longer readable.
- [ ] The keys still work.

## macOS

### 1. Check that the Keychain answers

`security` comes with the system; there is nothing to install.

```bash
security find-generic-password -s opensoma -a clave-maestra
```

Before using opensoma it has to say the item was not found. That is fine.

### 2. Load a test key in opensoma

Open opensoma, **Configuración → Claves**, and load `PRUEBA_MAC` with the value `prueba-1234-abcd`.

The first time macOS may ask whether you let the program use the Keychain: choose **Always Allow**. Write down
whether it asked and how many times.

- [ ] The screen says **"Se guardan cifradas con el Llavero de macOS"** (They're saved encrypted with the macOS
      Keychain).
- [ ] The key shows up with only its last 4 characters.

### 3. Look at the file

```bash
cat ~/.opensoma/secrets.json
```

- [ ] It says `"protection": "keystore"`.
- [ ] The value starts with `v1:` and the test text does not appear.

```bash
grep -c "prueba-1234-abcd" ~/.opensoma/secrets.json
```

It has to print `0`.

### 4. Check that the master key is in the Keychain

```bash
security find-generic-password -s opensoma -a clave-maestra
```

Now it has to show the item's data (without `-w` it does not show the value).

- [ ] The item exists.

### 5. Close, open and use

- [ ] After closing and opening opensoma, the key is still in the list.
- [ ] macOS does not ask again every time (if it asks on every start, write it down: it has to be adjusted).
- [ ] A session or a chat that uses a real key can read it.

## If something looks different

| What you see | What it means | What to do |
|---|---|---|
| The Claves screen says **"Ahora no están cifradas"** (They are not encrypted right now) (Linux) | opensoma did not find the keyring: `secret-tool` is missing, or the session has none (SSH, no desktop) | Install `libsecret-tools`, log into your desktop session and open opensoma again: they get encrypted on their own |
| The file says `"protection": "file"` | The same: it was stored unencrypted, with permissions only | Same as above |
| "No se pudo abrir el almacén de claves del sistema" (The system key store could not be opened) | The keyring is locked and there are keys already encrypted | Unlock it (on Ubuntu, with Passwords and Keys; on macOS, with Keychain Access) and try again |
| Step 2 on Linux hangs | The keyring asks to be unlocked with a window that does not show up | Write it down: it is the case we most want to know about |
| A key stopped working after the migration | It should not happen | Restore the copy (`cp ~/secrets.antes.json ~/.opensoma/secrets.json`) and report it |

## Going back and cleaning up

To delete the test key, use the button on the Claves screen. To also remove the master key from the keyring
(**only if no keys encrypted with it remain**: whatever is encrypted becomes unreadable):

```bash
secret-tool clear service opensoma account clave-maestra
```

```bash
security delete-generic-password -s opensoma -a clave-maestra
```

The first one is for Linux; the second, for macOS.

## What to write down when you finish

- The system and its version (for example, Ubuntu 24.04 with GNOME).
- Whether opensoma ran from source, from the `.deb` or from the `.AppImage`.
- Which checkboxes in this guide ended up ticked and which did not.
- What the Claves screen said, word for word.
- Whether the system asked for anything (a window to unlock the keyring, a permission) and how many times.

With that, the **Status** column in the table above and the one in
[11 · Security and secrets](../architecture/11-security-and-secrets.md) get updated.
