export const cuisines = ['Indian', 'Italian', 'Chinese'];

export function discovery(search) {
  const params = new URLSearchParams(search);
  const cuisine = params.get('cuisine');
  const valid = cuisines.includes(cuisine);
  const browse = valid || params.get('browse') === '1';
  const suffix = valid ? '?cuisine=' + cuisine : browse ? '?browse=1' : '';
  return {
    cuisine: valid ? cuisine : '',
    role: browse ? 'Customer' : params.get('role') === 'Chef' ? 'Chef' : '',
    destination: browse ? '/customer/dashboard' + suffix : '/customer/',
    suffix,
  };
}
