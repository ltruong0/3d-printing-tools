# Self-hosting (optional)

Serves the whole `site/` folder (landing page and all tools) from an unprivileged nginx container.
Not needed for GitHub Pages or any other static host.

## Build the image

Run from the repository root, because the image copies `site/`:

    docker build -f deploy/Dockerfile -t skadis-mount-generator:1.0.0 .

Either push it to your registry and update `image:` in `deploy/k8s/skadis.yaml`, or load it straight
into k3s on every node that may run the pod:

    docker save skadis-mount-generator:1.0.0 | sudo k3s ctr images import -

Build for the node architecture (`--platform linux/amd64` or `linux/arm64`) if it differs from your build machine.

## Deploy

    # edit the Ingress host in deploy/k8s/skadis.yaml first
    kubectl apply -f deploy/k8s/skadis.yaml
    kubectl -n skadis port-forward svc/skadis-mount-generator 8080:80   # test without ingress

## Notes

- The image, namespace and resource names still say `skadis-mount-generator` from when this served
  only that tool; rename them if you like.
- Works over plain HTTP; nothing in it needs a secure context.
- The Skadis tool loads fonts from Google Fonts. Offline, it falls back to system fonts and works the same.
- A ConfigMap cannot hold the site: the WASM kernel is 22 MB, over the 1 MiB ConfigMap limit.
