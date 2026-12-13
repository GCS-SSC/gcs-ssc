# One GitHub-built image for AWS and Railway

`.github/workflows/publish-demo-image.yml` builds the canonical Dockerfile only
when manually triggered using GitHub Actions **Run workflow**. Pushes to `main`
do not trigger an image build. It publishes the shared demo
image to **`ghcr.io/gcs-ssc/gcs-ssc-demo`**. AWS and Railway pull the same digest;
neither platform needs to rebuild it.

## Build and publish

The [publishing workflow](../.github/workflows/publish-demo-image.yml) builds the
image from public workspaces, then checks out pinned private tooling to test it
against disposable business and access-history PostgreSQL instances. Configure
`PRIVATE_TOOLING_READ_TOKEN` with read access to `GCS-SSC/gcs-ssc-tooling` for
verification. The workflow publishes the tested image with `GITHUB_TOKEN`.

The `demo-image` workflow artifact contains the immutable registry reference in
`demo-image.json`. The workflow verifies anonymous pull access and updates `latest`
only for a verified `main` build. Promote the digest separately to deploy AWS or
Railway. GitHub Pages has its own [browser-demo workflow](../.github/workflows/deploy-demo.yml).

### One-time public package setting

GitHub Container Registry does not inherit a public repository's visibility.
After the first push, open the organization's **Packages → gcs-ssc-demo →
Package settings → Change visibility → Public**. Public GHCR images allow
anonymous pulls. Keep the source repository linked and grant it Actions write
access if your organization disables automatic inheritance.

The first workflow may finish with a failed anonymous-pull check until this is
done; its image and release artifact have already been published. After changing
visibility, verify that digest anonymously (no rebuild is needed), then promote
it. Subsequent workflow runs perform this verification automatically.

```bash
registry_config=$(mktemp -d)
docker --config "$registry_config" pull ghcr.io/gcs-ssc/gcs-ssc-demo@sha256:REPLACE_WITH_DIGEST
rm -rf "$registry_config"
```

See [GitHub package visibility](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)
and [publishing container images](https://docs.github.com/en/actions/tutorials/publish-packages/publish-docker-images).

## Promote a release to both platforms

`deployment/demo-image.json` is the shared release pin. Its initial `image: null`
leaves Railway's current GitHub/Dockerfile source in place; AWS requires an
explicit `DemoImage` parameter until a release is pinned. After the workflow has
published a usable public image, download its artifact from the run page or:

```bash
# Run from the repository root. Replace RUN_ID with the successful build run.
release_dir=$(mktemp -d)
gh run download RUN_ID --repo GCS-SSC/gcs-ssc --name demo-image --dir "$release_dir"
cp "$release_dir/demo-image.json" deployment/demo-image.json
rm -rf "$release_dir"
```

The file will contain a reference such as:

```json
{
  "image": "ghcr.io/gcs-ssc/gcs-ssc-demo@sha256:<64-hex-character-digest>"
}
```

Commit the real manifest to track the chosen release. Both IaC definitions
validate the digest reference and reject mutable tags or non-demo image names.
Retain GHCR versions used by running deployments and rollback candidates; a
digest pin does not protect an image from registry deletion.

### AWS

For routine GCS refreshes, `bun run aws:demo:refresh` deploys the approved immutable
digest in `deployment/demo-image.json`. Approve the published release digest in
that manifest before refresh. Add `--reset-db` for an explicit GCS demo database
wipe and reseed, or `--preview` to inspect the target. The
[AWS runbook](deployment-aws.md#one-command-demo-refresh) documents failure
recovery and retained storage. Refresh leaves the release pin unchanged.

From `infra/aws`, run the usual `bun run cdk diff GcsSscDemo` and
`bun run cdk deploy GcsSscDemo`, preserving any budget context values. CDK
uses the manifest digest directly. No Docker daemon, ECR image publication,
registry credentials, or GHCR token is required on the deploying machine or ECS.
Before the first manifest promotion, supply
`--parameters DemoImage=ghcr.io/gcs-ssc/gcs-ssc-demo@sha256:…` at deployment.
Use the shared manifest for coordinated releases instead of separate parameters.

ECS overrides the startup command with `node .output/server/aws-start.mjs`, which
assembles the RDS connection and extension key from AWS secret inputs. The
[AWS runbook](deployment-aws.md) covers bootstrap and infrastructure.

### Railway

Use the existing linked **GCS Demo / demo / gcs-ssc** environment:

```bash
railway config plan
railway config apply
```

With a populated manifest, `.railway/railway.ts` uses the pinned image source.
Railway retains legacy Dockerfile build fields on this image service; they do not
build the image. The database, volumes, domain, environment, and preserved secrets
remain configured as before. The image's default command remains
`node .output/server/index.mjs`; do not copy the AWS command override to Railway.
The runtime must stay `ENVIRONMENT_TYPE=demo` to match the image.

Public images require no registry credentials or private-registry plan feature.
If configuring through the Railway UI, set the same digest under Source and
remove the GitHub source connection, but keep the IaC manifest in agreement.
The [Railway runbook](../.railway/README.md) explains the existing resource graph.

Verify each platform's `/api/health`, login, NCIA agency and thirteen agreements, and completed Payments 168/172 after
deployment. Updating a manifest alone does not apply infrastructure; run each
platform's deployment command. Switching sources does not reset data.

## Rollback and reset

Restore a previously published manifest and apply both deployments. A different
schema baseline requires a clean database cutover and its matching seed; image
rollback does not reverse database migrations.

The Railway reset helper currently uploads temporary Dockerfiles and targets the
former `Postgres` service layout. It refuses an image-pinned checkout before
making Railway calls. It cannot reset the current `GCS DB` image deployment;
update its target and recovery sequence before using it again. Do not use the old
upload-based recovery command against an image-mode service.

## Local verification

```bash
bash -n scripts/test-container-image.sh
cd infra/aws
bun run typecheck
bun run synth --quiet
```

The shared image, Railway, and AWS automated tests require the private tooling checkout.

With Docker available, build using the workflow's arguments and run
`bash scripts/test-container-image.sh IMAGE`. The smoke script creates and
removes only its uniquely named disposable containers, network, and volume.
It never uses a host `DATABASE_URL` or an existing deployment.
