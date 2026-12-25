/** @param {string} value */
const escapeHtml = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * @param {{ name: string, url: string, intro: string, action: string, footer: string }} content
 */
function render({ name, url, intro, action, footer }) {
  return {
    text: `Olá, ${name}.\n\n${intro}\n\n${url}\n\n${footer}\n\nSArIA`,
    html: `<div style="font:16px/1.5 Arial,sans-serif;color:#13202b;max-width:480px">
<p>Olá, ${escapeHtml(name)}.</p><p>${intro}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 16px;background:#f2b84b;color:#13202b;text-decoration:none;font-weight:600;border-radius:4px">${action}</a></p>
<p style="color:#51646f;font-size:14px">${footer}</p><p>SArIA</p></div>`,
  };
}

/** @param {{ name: string, url: string }} params */
export const verificationEmail = ({ name, url }) => ({
  subject: "Confirme seu e-mail na SArIA",
  ...render({
    name,
    url,
    intro: "Confirme seu e-mail para começar a usar a SArIA.",
    action: "Confirmar e-mail",
    footer: "O link vale por 1 hora. Se você não criou uma conta, ignore esta mensagem.",
  }),
});

/** @param {{ name: string, url: string }} params */
export const resetPasswordEmail = ({ name, url }) => ({
  subject: "Crie uma nova senha na SArIA",
  ...render({
    name,
    url,
    intro: "Recebemos um pedido para trocar a senha da sua conta.",
    action: "Criar nova senha",
    footer: "O link vale por 1 hora. Se não foi você, ignore esta mensagem: sua senha continua a mesma.",
  }),
});
