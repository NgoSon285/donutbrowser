import { HttpError, readJson, send } from '../lib/http.mjs';
import { createCampaign, updateCampaign, deleteCampaign, findCampaign, moveCampaign, setCampaignMusic, startCampaign, stopCampaign } from '../services/campaigns.mjs';
import { shortAffiliateLink } from '../services/product.mjs';

// ponytail: any live Shopee product works; a dead one makes the check fail and the user is just asked to confirm
const SAMPLE_LINK = 'https://shopee.vn/product/1692280858/56905574316';

export default function campaignRoutes(router) {
  // body: campaign form; ?start=1 starts it right away
  router.add('POST', '/api/campaigns', async ({ req, res, query }) => {
    const c = await createCampaign(await readJson(req));
    send(res, 200, query.get('start') === '1' ? startCampaign(c) : c);
  });
  // before starting: can addlivetag make short links for this affiliate ID? -> { ok, error }
  router.add('POST', '/api/campaigns/shortlink-check', async ({ req, res }) => {
    const { affiliateId = '', subId = '', link } = await readJson(req);
    try {
      await shortAffiliateLink(link || SAMPLE_LINK, String(affiliateId), String(subId));
      send(res, 200, { ok: true, error: null });
    } catch (e) {
      send(res, 200, { ok: false, error: e.message });
    }
  });
  const get = id => findCampaign(id) ?? (() => { throw new HttpError(404, 'Không thấy chiến dịch'); })();
  router.add('PATCH', '/api/campaigns/:id', async ({ req, res, params }) => send(res, 200, await updateCampaign(get(params.id), await readJson(req))));
  router.add('POST', '/api/campaigns/:id/start', ({ res, params }) => send(res, 200, startCampaign(get(params.id))));
  router.add('POST', '/api/campaigns/:id/stop', ({ res, params }) => send(res, 200, stopCampaign(get(params.id))));
  // body: { music: StoryboardMusic | null } -> { campaign, updated: storyboards not joined yet }
  router.add('PATCH', '/api/campaigns/:id/music', async ({ req, res, params }) => {
    const c = get(params.id);
    const updated = setCampaignMusic(c, (await readJson(req)).music);
    send(res, 200, { campaign: c, updated });
  });
  router.add('PATCH', '/api/campaigns/:id/project', async ({ req, res, params }) => send(res, 200, moveCampaign(get(params.id), (await readJson(req)).projectId)));
  router.add('DELETE', '/api/campaigns/:id', ({ res, params }) => { deleteCampaign(get(params.id)); send(res, 200, { ok: true }); });
}
